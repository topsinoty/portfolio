# Architecture

How the system is built and where a change goes. Why it exists is in `foundation.md`. What it must do is in
`requirements.md`. Sections describe the target; "Today" at the end lists where the code still differs.

## Two versions, one tree

- **Static:** `pnpm build` runs the site build over `os/` and writes an immutable release (pages, `_os/index.json`,
  the tracked tree, package artifacts, `manifest.json`) plus the `/_build.json` pointer. The site Worker serves it.
- **Stateful:** Enter system loads firmware from that release. Firmware boots the kernel and programs from
  the release's verified artifacts and mounts the visitor's saved files. The CV becomes workspace 1 of the running
  desktop.

Both read the same tree. The static pages are what the site build rendered from that tree in CI.

## Layers

| Layer     | Runs on               | Holds                                                                                       | Never                                        |
| --------- | --------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Firmware  | The tab's main thread | The compositor and terminal views, drivers, the loader, the watchdog, the recovery controls | Runs command or app code, or kernel logic    |
| Kernel    | Its own Worker        | Process table, message router, capabilities, permission checks, the state store             | Touches the DOM or holds a program's objects |
| Processes | One host Worker each  | A command or program with its own globals, ports and state                                  | Share a Worker with another process          |

The client is fully trusted. The site Worker only serves bytes; no system logic runs on a server.

## Processes

- **One shape.** To its program, every process is Worker-shaped: `postMessage`, `onmessage`, `terminate`. The same
  program runs unchanged wherever it is placed.
- **Hosts.** A host is a real Worker that runs exactly one process. The Worker is the isolation boundary: the platform
  gives it its own globals, so no process can change another's built-ins. Modules are plain ES modules; the host imports
  them by `import()` from `data:` URLs that the loader links.
- **Messages only.** Data crosses processes by structured clone or transfer, never by reference. A process reaches
  anything beyond itself only through a port the kernel handed it. Holding a port is the capability.
- **Kernel state** is a store: only the kernel changes it, and it publishes a snapshot plus numbered events.
  `/proc`, `/sys` and the bar read that. A reader subscribes, takes the snapshot, drops older events and resyncs on a
  gap.

## Catching itself

- **Liveness.** The watchdog pings the kernel; the kernel pings every host. A host that misses its deadline is
  terminated, and its processes exit through the kernel's single cleanup path with the reason `hung`.
- **Recovery.** If the kernel stops answering, firmware stops it and offers Retry and recovery. System services are
  pure packages inside the kernel or the firmware, so there is no server to restart.
- **Memory.** Budgets from `/etc/watchdog.toml` are checked per host, keyed by program name, and a host over budget is
  stopped.
- **Containment,** smallest to largest: process (its Worker), tab. The main thread runs only firmware, so it always
  answers.

## Loading

1. Firmware reads the manifest and index from the pinned release and checks their hashes.
2. For each program the kernel spawns, the loader finds its artifact by path in the release lock, fetches it by hash
   and verifies it.
3. The loader links the artifact's imports to `data:` URLs of its verified dependencies (`linkModule` in
   `packages/pkgm`) and gives the entry URL to a host.
4. Boot reports each step and artifact with its size and time.

## Where each part lives

| Part                            | Layer                             | Source                                                                                                   |
| ------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Boot, drivers, loader, watchdog | Firmware                          | `os/boot`; the display draws only, in `os/boot/display`                                                  |
| Kernel                          | Kernel                            | `packages/kernel`                                                                                        |
| Filesystem, overlay, storage    | Kernel                            | `packages/kernel/src/files` run by `os/lib/runtime/kernel/files.ts`, stores in `os/boot/workspace`       |
| Windows, workspaces, keys       | Compositor, in firmware           | `packages/wm` run by `os/boot/compositor.ts`, configured by `wm.toml`                                    |
| Terminal                        | Terminal view, in firmware        | `packages/tty` in `os/boot/display/terminal.ts`, `os/boot/transcripts.ts`                                |
| Shell and prompt                | Program                           | `packages/shell`                                                                                         |
| Commands                        | Program, one file each            | `os/bin`                                                                                                 |
| Installed apps                  | Program, through one host         | `os/bin/pkgm.ts`, `os/libexec/pkgm-install.ts`, `os/lib/runtime/app.ts`, `os/lib/runtime/kernel/apps.ts` |
| Site build                      | Build tooling                     | `packages/site-build`, `os/lib/site`, `os/boot/node/build.ts`                                            |
| Release assembly and manifests  | Build tooling and the site Worker | `packages/release`                                                                                       |
| Package checks and linker       | Build tooling and loader          | `packages/pkgm`                                                                                          |
| Site hosting                    | Hosting Worker                    | `os/boot/node/site-worker`                                                                               |
| Shared helpers                  | Linked into every artifact        | `packages/core`                                                                                          |

Each package's `provides` and `requires` in `package.toml` form the dependency graph. An interface is a WIT file,
`os/share/interfaces/{name}@{major}.wit`, beside a TOML that holds what WIT cannot say: access, description and port
methods. Every package is a WebAssembly component; pkgm checks its exports and imports against the WIT at lock and at
install, and transpiles it to a module with jco, the same code in Node and in the browser. Imports never point upward: the kernel knows nothing above it, and the
site build knows only snapshots. Cargo dependencies enforce this, and `config/boundaries.ts` keeps host code on `@packages/<name>`.
Host code compiles against the contract's types, so a package can live in its own repo. `[sources]` in
`os/etc/packages.toml` names where it comes from and which version to follow; `pnpm lock` pins one release and
`pnpm lock update` moves `latest` pins forward. pkgm checks and links every package, so pkgm and core stay in this repo.

A package is an installable artifact, not a one-function or one-crate rule. Keep code with the owner and lifecycle
that already coordinate it. Split an artifact when a consumer needs an independently versioned contract, dependency
set or resource boundary. One artifact can provide several interfaces; code used by one process does not need its
own interface or process. The TTY Rust package owns both terminal and transcript state; the firmware terminal view
drives it and saves the transcripts through the kernel. wm and tty ship inside the firmware bundle, built from the
packages the lock pins.

Site build and release stay separate artifacts: the site worker uses release verification without loading the site
renderer. Both are in the build lock only; the browser system neither builds nor verifies.

## Where a change goes

| Change                                            | Home                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| What a command does                               | Its own file in `os/bin`, `os/bin` or `os/bin`, exporting `spec` and `run` |
| Argument parsing shared by commands               | `os/lib/command`                                                           |
| Boot steps and firmware composition               | `os/boot`                                                                  |
| Public pages: content, schemas, templates, styles | `os/srv/site`                                                              |
| Defaults the visitor can override                 | `os/etc/*.toml`, overridden by `~/.config/*.toml`                          |
| Package lists and pins                            | `os/etc/packages.toml`; generated `os/var/lib/pkgm/` (`meta.json`, locks)  |
| A new interface                                   | A definition in `os/share/interfaces` plus a provider                      |
| Local servers and builds                          | `scripts/`                                                                 |
| Documentation, the spec                           | `docs/` at the repository root                                             |

The system uses its own programs. Anything that needs what a command does runs that command, or asks the service that
owns the behaviour, through a port.

## Language boundary

Rust packages own system and application state, decisions, and algorithms behind `topsi_core::Package`. TypeScript
owns platform access and routing: DOM, browser storage, message ports, Workers, Fetch, and Node filesystem calls. A
TypeScript driver sends contract messages to the Rust owner and turns its effects into platform actions. Contract
data stays independent of either language in interface WIT, interface TOML and package messages; any language that
builds a component can provide a package. Do not keep a second
TypeScript implementation of a Rust package's rules.

## Information and ownership

Published, live and personal information stay apart; a save never means published.

| Fact                                 | Owner          |
| ------------------------------------ | -------------- |
| Release content and build output     | The release    |
| Processes, ports, mounts, interfaces | The kernel     |
| Windows, focus, workspaces           | The compositor |
| Saved revision, storage and its name | The kernel     |

## Origins

One origin, `site`, serves releases, the CV and the firmware, and trusts only code from the pinned release; edits
are data. It is defined in `os/boot/node/site-worker/origins.ts`.

## Today

The release boots a Rust/WASM kernel, which mounts the filesystem in its own Worker. The package lock pins their compiled artifacts. Browser firmware loads and checks the runtime plan and program records; every process, the kernel included, runs in its own host Worker. TTY and its transcript state are one Rust package. Node builds the CV by passing the site files to the `site-build` package directly; the OS has no build command until a browser host can run one. Python runs development and release tooling.

Release verification and package selection, metadata validation, dependency resolution, module linking, executable graph selection, and declared import checks run in Rust packages. TypeScript keeps
structural type descriptions and adapters for TOML decoding, module parsing, Fetch, and browser storage. The JSON
Schema files in `os/srv/site/schema` are the content contract that `site-build` validates against. Shared path and directory-name ordering, canonical JSON, terminal, MIME, log-buffer, and watchdog rules run in the Rust core
package; its adapter in `os/lib/runtime/core` translates browser-safe values to and from that contract and supplies
timer and ping effects. Kernel process state also decides whether a startup deadline still applies; TypeScript supplies the timer
and performs host cleanup. The watch policy (interval, deadline and memory budget) is parsed and selected by the Rust
kernel from `/etc/watchdog.toml`. Filesystem transactions keep their revision, snapshot bytes, and edit list in
the Rust filesystem package; its adapter fetches the snapshot and exchanges transaction messages. The kernel package
owns event records and sequence numbers; TypeScript dispatches each event to host listeners.
The kernel also bounds permission-prompt reason text before the browser permission adapter displays it.
The kernel merges mount children into filesystem listings and sorts them with the shared core comparator; the
filesystem adapter supplies the underlying directory entries. It also builds the `/proc`, `/sys`, `/dev`, and log
file records and decides mount-list labels and access flags from filesystem backend facts; browser code converts
those records into the read-only virtual filesystem adapter. The kernel validates every
path, resolves it to a mount and a mount-relative path, rewrites edits for one mount, and reports a missing parent of
a mount as a directory. It also picks exit codes for each stop reason, checks `cd` targets, `wait` pids and program
names, decides when a provider needs consent, and assembles the system snapshot. The filesystem package owns status
defaults, release index membership and the workspace reset check. Each kernel operation returns the events it
causes, and the adapter only dispatches them. TypeScript still holds the host timing and home defaults in
`os/lib/runtime/kernel/composition.ts`; the kernel's process state is created fresh on each boot rather than
restored.

The browser desktop supports terminal commands, installed apps and `reset`, which discards the visitor's changes. Internal page links navigate within the CV workspace while the desktop stays running. The browser test covers this flow and session reload in Chromium and WebKit.

The compositor runs on the main thread: it calls the pure wm package directly, whose built-in
`packages/wm/wm.toml` holds every default; `/etc/wm.toml` and `~/.config/wm.toml` hold only changes (`wm reload`
applies them), and owns windows, focus, workspaces and keys; a `[bind]` entry maps a
key to `focus`, `workspace`, `close`, `exec` (start a program with no window) or `open` (start it in a window). It
starts programs and saves the desk through the kernel. `window@1` (open and reload) is answered by the platform for
`open` and `wm reload`. The kernel hands each terminal program's streams to the page, where the terminal view
draws them with the tty package.

The system names no app. `pkgm install id source` fetches a release through `/_relay`, checks its hash and contract,
shows what its manifest asks for and, if the visitor agrees, writes the record and archive to `~/.local/state/apps`.
The kernel registers each record's commands under `~/.local/bin` and runs them through the one app host, in their own
Worker, under the watchdog, with only the granted paths and declared interfaces (`open` ones need no grant), reaching
files through its `fs` effect. An app runs in the caller's terminal, or with
`open` in a window of its own, which the kernel allows only with `display@1`. The contract is in
`docs/runbooks/write-an-app.md`.
