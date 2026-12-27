# What the system is (from the code)

Every claim here was read in the code on 2026-12-27, and each one names its file. Where only a doc says something,
it is marked _(docs only)_.

## 1. The product

- `os/` is the distro, the tree the system runs. The build (`scripts/build.ts`, `scripts/site.ts`) turns it into a
  release in `dist/`.
- The public pages are static HTML, built by the external package `site-build` (`topsinoty/topsi-site-build`, pinned
  in `os/etc/packages.toml`) from `os/srv/site`.
- **Enter system** loads `boot.js`, which calls `boot()` in `os/boot/boot.ts`.
- Hosting is one Worker, `scripts/site-worker/`. It serves release files and sets the headers in
  `scripts/site-worker/worker.ts` (CSP, COOP `same-origin`, CORP `same-origin`; no COEP).

## 2. Size

| Area                                               | Lines | Language              |
| -------------------------------------------------- | ----- | --------------------- |
| `modules/` (core, kernel, pkgm, transpile)         | 8,263 | Rust                  |
| `os/lib/` (runtime, host, command)                 | 5,538 | TypeScript            |
| `os/boot/` (firmware, display, drivers, workspace) | 2,929 | TypeScript            |
| `scripts/`                                         | 1,764 | TypeScript and Python |
| `os/bin/` (`pkgm`, `reset`)                        | 253   | TypeScript            |
| `test/`                                            | 904   | TypeScript            |
| `os/share/interfaces/*.wit`                        | 803   | WIT                   |

There is about as much TypeScript (8.7k lines) as Rust (8.3k lines).

## 3. Boot, as it actually runs

1. `os/boot/boot.ts` `boot()` → `startMachine` in `os/boot/browser.ts`.
2. The **main thread** creates the display server (`os/boot/drivers/display.ts` → `os/boot/display/`), the storage
   driver, the network driver and a `Loader` (`os/boot/loader.ts`). It also fetches the runtime plan
   (`releaseFiles.runtime`).
3. `powerOn` (`os/boot/machine.ts`) opens a `Hosts` table (`os/boot/drivers/hosts.ts`). Each host is
   `new Worker(_hosts/host.js)`. The first host is `"kernel"`.
4. The kernel Worker runs `os/lib/runtime/kernel/entry.ts`. That TypeScript loads the Rust **kernel** component
   (`modules/kernel`, exports `os` and `files`), drives it, and launches every other process in a Worker of its own
   through the main thread's `Hosts`.
5. `os/lib/runtime/kernel/setup.ts` spawns `/bin/pkgm.ts setup`, which installs the `boot` list of
   `os/etc/packages.toml` (including `shell`, `tty` and `wm`). It then finds the command `"wm"` and starts it.

## 4. The interfaces, as declared (`os/share/interfaces/`)

Two kinds of WIT live side by side.

### 4a. Step-machine packages: typed, but each has one method

Every one of these has the same resource:
`create(config)`, `restore(state)`, `step(message) -> list<effect>`, `save() -> state`.

| WIT                  | Message variant       | What the messages are                                                                                                                                         |
| -------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core@1` `core`      | 14 cases              | Pure functions: `normalize`, `parent-of`, `name-of`, `is-within`, `compare-paths`, `content-type`, `is-digits`, `control-key`, `terminal`, plus the watchdog. |
| `os@1` `os` (kernel) | 41 cases              | Kernel calls: `spawn`, `kill`, `wait`, `stat`, `list`, `resolve`, `reserve`, `confirm`, `valid`, `close` …                                                    |
| `os@1` `files`       | 19 cases              | Filesystem: `read`, `stat`, `list`, `commit`, `filled`, `persisted`, transactions …                                                                           |
| `app@1` `app`        | 8 messages, 5 effects | Every installed app: `init`, `stdin`, `resize`, `stop`, `result`, `input`, `child`, `serve` → `write`, `exit`, `call`, `fs`, `reply`                          |

The TypeScript side calls these by building tagged objects. For example, every path operation in
`os/lib/runtime/core/paths.ts` is `core({ tag: "normalize", val: … }, "path")`, a round trip through a component's
`step`.

### 4b. Service interfaces: named, but untyped

| WIT                 | Declares                                                                                                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `os@1` `service`    | `spawn: func(); kill: func(); wait: func(); clock: func(); ps: func(); mount: func(); snapshot: func(); subscribe: func(); register: func(); provide: func(); shutdown: func();`. Only `write`, `chdir` and `bindings` have parameters or results. |
| `process@1`         | `snapshot: func();`                                                                                                                                                                                                                                |
| `session@1`         | `reset: func();`                                                                                                                                                                                                                                   |
| `packages@1`        | `download: func(url: string);` (no result)                                                                                                                                                                                                         |
| `workspace@1`       | `status: func(); effect: func(path: string);`                                                                                                                                                                                                      |
| `program@1`         | `start: func(); stop: func();`                                                                                                                                                                                                                     |
| `display@1`         | Typed: `open(title) -> u32`, `draw(surface, frame)`, `title`, `close`.                                                                                                                                                                             |
| `display-manager@1` | Typed: `subscribe()`, `arrange(desk)`, `grab(grabs)`, `close(surface)`.                                                                                                                                                                            |

Calls to these go through `serviceCall` (`os/lib/runtime/requests.ts`):
`{ id, interface, method, args: <JSON string> }`. The real parameters and results of most methods are defined only
by the TypeScript that serves them.

## 5. How a package does I/O

A step machine cannot wait, so I/O is spread across messages:

- **Files:** TypeScript sends `read {request, path}`. The `files` package answers with a `fetch(path)` effect. The
  host fetches the bytes and sends `filled` back. Then the package emits `reply {request, answer}`
  (`os/lib/runtime/filesystem/fs.ts`, `modules/kernel/src/files/`).
- **Apps:** an app emits `call {id, …}` or `fs {id, …}`. The host performs it and later steps the app with
  `result {id, outcome}` (`os/lib/runtime/app.ts`).
- **Replay journal:** `modules/core/src/journal.rs` is a replay record (`known`, `wanted`, `pending`, `detached`)
  that lets a package re-run a step until all its fetches are known. Nothing in this repo uses `Journal`; it is
  exported from core, perhaps for the external packages.

The same file operations appear in four vocabularies:

| Vocabulary            | Where          | Operations                                                                  |
| --------------------- | -------------- | --------------------------------------------------------------------------- |
| `core` `call`/`reply` | `core@1` types | status, stat, read, list, write, workspace, clock, spawn, wait, kill, chdir |
| `app@1` `file-op`     | `app@1`        | read, write, list, stat, mkdir, remove                                      |
| `files-message`       | `os@1` `files` | read, stat, list, commit, …                                                 |
| kernel messages       | `os@1` `os`    | stat, list, chdir, resolve, …                                               |

## 6. Programs: two kinds

- **Distro commands** are TypeScript modules in `os/bin/` (`pkgm.ts`, `reset.ts`). Each runs in its own Worker
  against a `ProgramContext` (`os/lib/runtime/kernel/types.ts`) and calls `os/lib/runtime/*` directly. For example,
  `pkgm install` is TypeScript in `os/bin/pkgm.ts`, `os/lib/runtime/install.ts`, `apps.ts`, `lock.ts` and `pkgm.ts`;
  it calls the Rust `pkgm` component for checks and linking.
- **Apps** are WebAssembly components on `app@1`. Installing one transpiles it to an ES module (`modules/transpile`,
  jco's bindgen). That refuses any import (`UNSUPPORTED_IMPORTS`), so an app cannot import even its declared
  interfaces; it reaches them only through the `call` effect. `os/lib/runtime/app.ts` runs it.
- `shell`, `tty` and `wm` are apps from external repos. `open` is not in this repo; it is probably a shell builtin.
- The kernel names an app: `os/lib/runtime/kernel/setup.ts:16` spawns `/bin/pkgm.ts setup`, and line 33 looks up
  the command named `"wm"` to start the desktop.

## 7. Package manager

- Descriptor: `package.toml` (`id`, `version`, `format = 'component'`, `provides`, `requires`, `uses`, `commands`,
  `read`, `write`, `memory`, `interfaces`). Its schema comes from `modules/pkgm/src/metadata.rs`.
- Locks: `os/etc/packages.toml` → `os/var/lib/pkgm/{meta.json,boot.lock,build.lock}` (`modules/pkgm/src/lock.rs`).
- Checks: `modules/pkgm/src/component.rs` and `validator.rs` check the exports against the WIT and the imports
  against what is declared.
- Linking: `modules/pkgm/src/linker.rs` and `archive.rs` build the archive of modules. The browser `Loader` links
  imports to it.
- The same flow also runs in the build: `scripts/pkgm/` (TypeScript).

## 8. State and reload

- The kernel's `machine-state` and `files-state` are records in `os@1`. The session is saved as `STATE_DIR/system.json`
  _(docs only)_ through storage drivers (`os/boot/workspace/`).
- The host never calls `save` or `restore` on an app (`os/lib/runtime/app.ts` calls only `create` and `step`).
- The `ask` access level always refuses, because no part asks for consent (`os/etc/access.toml` uses no `ask`).
- `workspace@1.effect` has no server.

## 9. Words

- "journal" means the system log (`os@1` message `journal`, `/var/log/system.log`) and also the replay record
  (`core::journal::Journal`).
- "package", "program", "app", "command", "service", "interface", "driver" and "host" are all in use. A distro
  command is a program but not a package, and an app is a package that adds commands.
