# Architecture

How the system is built and where a change goes. Why it exists is in `foundation.md`. What it must do is in
`requirements.md`. Sections describe the target; "Today" at the end lists where the code still differs.

## Two versions, one tree

- **Static:** `pnpm build` runs the site build over `os/` and writes an immutable release (pages, `_os/index.json`,
  the tracked tree, package artifacts, `manifest.json`) plus the `/_build.json` pointer. The site Worker serves it.
- **Stateful:** Enter system loads firmware from that release. Firmware boots the kernel, servers and programs from
  the release's verified artifacts and the visitor's installation. The CV becomes workspace 1 of the running desktop.

Both read the same tree. The static pages are what the build program wrote when the system built itself in CI.

## Layers

| Layer     | Runs on                           | Holds                                                                                     | Never                                        |
| --------- | --------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------- |
| Firmware  | The tab's main thread             | Drivers (DOM compositor, input, devices), the loader, the watchdog, the recovery controls | Runs program code or kernel logic            |
| Kernel    | Its own Worker                    | Process table, message router, capabilities, permission checks, the state store           | Touches the DOM or holds a program's objects |
| Processes | One host Worker each              | A server or program with its own globals, ports and state                                 | Share a Worker with another process          |
| Modified  | A runner frame on a separate site | A visitor's modified system with its own kernel                                           | Reach the site origin                        |

The client is fully trusted: apps a visitor installs run as ordinary processes, each in its own host Worker. Hosting Workers
(site, preview, runner, auth) only serve bytes and guard trust boundaries. No system logic runs on a server.

## Processes

- **One shape.** To its program, every process is Worker-shaped: `postMessage`, `onmessage`, `terminate`. The same
  program runs unchanged wherever it is placed.
- **Hosts.** A host is a real Worker that runs exactly one process. The Worker is the isolation boundary: the platform
  gives it its own globals, so no process can change another's built-ins. Modules are plain ES modules; the host imports
  them by `import()` from `data:` URLs that the loader links. A visitor's modified programs can run in a runner frame.
- **Messages only.** Data crosses processes by structured clone or transfer, never by reference. A process reaches
  anything beyond itself only through a port the kernel handed it. Holding a port is the capability.
- **Kernel state** is a store: only the kernel changes it, and it publishes a snapshot plus numbered events. `ps`,
  `/proc`, `/sys` and the bar read that. A reader subscribes, takes the snapshot, drops older events and resyncs on a
  gap.

## Catching itself

- **Liveness.** The watchdog pings the kernel; the kernel pings every host. A host that misses its deadline is
  terminated, and its processes exit through the kernel's single cleanup path with the reason `hung`.
- **Restart.** A terminated server restarts from its verified artifact. If the kernel stops answering, firmware stops
  it and offers Retry, recovery and export.
- **Memory.** Budgets from `/etc/os.toml` are checked per host, keyed by program name, and a host over budget is
  stopped.
- **Containment,** smallest to largest: process (its Worker), runner frame (its own renderer process, because it is a
  separate site), tab. The main thread runs only firmware, so it always answers.

## Loading

1. Firmware reads the manifest and index from the pinned release and checks their hashes.
2. For each program the kernel spawns, the loader finds its artifact by path, in the release lock or the visitor's
   installation, fetches it by hash and verifies it.
3. The loader links the artifact's imports to `data:` URLs of its verified dependencies (`linkModule` in
   `packages/pkgm`) and gives the entry URL to a host.
4. Boot reports each step and artifact with its size and time.

Installed apps are state. `pkgm install <id> <url> [version]` runs as an ordinary command: it downloads the release
record and archive through `packages@1` (firmware fetches through the site's `/_relay`, a plain download pipe), checks
the hash and the `app@1` contract, and commits one change: the visitor's `/etc/packages.lock`, the records pkgm plans
from it (`/usr/share/applications/<id>.json`, with the kernel registration and shell binding) and the publisher's
archive, unchanged, at `/var/lib/pkg/<sha256>.zip`. Nothing is compiled: the archive's entry is the publisher's built
ES module. The kernel reads the records on boot and on every workspace revision and registers or drops commands to
match, so install, reload and remove take one path. To run an app the loader reads its record and archive, checks the
hash, links its `topsi:` imports and starts it through the `app.ts` adapter.

Edits to code, `/boot` or the locks take effect through a local rebuild and `reboot`, which starts the modified
installation in a runner frame.

## Where each part lives

| Part                            | Layer                                       | Source                                                     |
| ------------------------------- | ------------------------------------------- | ---------------------------------------------------------- |
| Boot, drivers, loader, watchdog | Firmware                                    | `os/boot`; the display draws only, in `os/boot/display`    |
| Kernel                          | Kernel                                      | `packages/kernel`                                          |
| Filesystem, overlay, storage    | Server                                      | `packages/fs`, stores in `os/boot/workspace`               |
| Windows, workspaces, keys       | Server, drawing through the display driver  | `packages/wm`, configured by `wm.toml`                     |
| Terminal                        | Server, drawing through the display driver  | `packages/tty`                                             |
| Shell and prompt                | Program                                     | `packages/shell`                                           |
| Commands                        | Program, one file each                      | `os/bin`, `os/usr/bin`, `os/usr/local/bin`                 |
| Editor and picker               | Program, drawing through the display driver | `packages/web-editor`, picker from `topsinoty/topsi-dmenu` |
| Site build                      | Program                                     | `packages/site-build`, `os/usr/lib/site/build`             |
| Releases, verify, changes       | Program                                     | `packages/release`                                         |
| Package manager and linker      | Program and loader                          | `packages/pkgm`                                            |
| Site and preview hosting        | Hosting Worker                              | `os/boot/node/site-worker`, `packages/preview`             |
| Shared helpers                  | Linked into every artifact                  | `packages/core`                                            |

Each package's `provides` and `requires` in `package.toml` form the dependency graph. Interface definitions live in
`os/usr/share/interfaces/{name}@{major}.toml`. Imports never point upward: the kernel knows nothing above it, and the
site build knows only snapshots. Cargo dependencies enforce this, and `config/boundaries.ts` keeps host code on `@packages/<name>`.
Host code compiles against the contract's types, so a package can live in its own repo. `[sources]` in
`os/etc/distro.toml` names where it comes from and which version to follow; `pnpm lock` pins one release and
`pnpm lock update` moves `latest` pins forward. pkgm installs every package, so pkgm and core stay in this repo.

A package is an installable artifact, not a one-function or one-crate rule. Keep code with the owner and lifecycle
that already coordinate it. Split an artifact when a consumer needs an independently versioned contract, dependency
set or resource boundary. One artifact can provide several interfaces; code used by one process does not need its
own interface or process. The TTY Rust package owns both terminal and transcript state; the OS TTY runtime routes
messages and persists the package state.

Site build and release stay separate artifacts: the site worker uses release verification without loading the site
renderer. The release artifact is about 40 KB; the site-build artifact is about 2 MB. They remain one publication
pipeline at the command layer, where the builder creates pages and the release step fingerprints and verifies them.

## Where a change goes

| Change                                            | Home                                                                                     |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| What a command does                               | Its own file in `os/bin`, `os/usr/bin` or `os/usr/local/bin`, exporting `spec` and `run` |
| Argument parsing shared by commands               | `os/usr/lib/command`                                                                     |
| Boot steps and firmware composition               | `os/boot`                                                                                |
| Public pages: content, schemas, templates, styles | `os/srv/site`                                                                            |
| Defaults the visitor can override                 | `os/etc/*.toml`, overridden by `~/.config/*.toml`                                        |
| Package selection and pins                        | `os/etc/distro.toml`, `catalog.json`, `build.lock`, `packages.lock`                      |
| A new interface                                   | A definition in `os/usr/share/interfaces` plus a provider                                |
| Local servers and builds                          | `scripts/`                                                                               |
| Documentation, the spec                           | `os/usr/share/doc/topsinoty.com`, linked from the repository root as `docs/`             |

The system uses its own programs. Anything that needs what a command does runs that command, or asks the server that
owns the behaviour, through a port.

## Language boundary

Rust packages own system and application state, decisions, and algorithms behind `topsi_core::Package`. TypeScript
owns platform access and routing: DOM, browser storage, message ports, Workers, Fetch, and Node filesystem calls. A
TypeScript driver sends contract messages to the Rust owner and turns its effects into platform actions. Contract
data stays independent of either language in interface TOML, JSON Schema, and package messages. Do not keep a second
TypeScript implementation of a Rust package's rules.

## Information and ownership

Published, live and personal information stay apart; a save, build or preview never means published.

| Fact                                 | Owner       |
| ------------------------------------ | ----------- |
| Release content and build output     | The release |
| Processes, ports, mounts, interfaces | The kernel  |
| Windows, focus, workspaces           | wm          |
| Saved revision, storage and its name | fs          |
| Unsaved text                         | The editor  |

## Origins

| Origin  | Serves                                          | Trusts                                               |
| ------- | ----------------------------------------------- | ---------------------------------------------------- |
| site    | Releases, the CV, the firmware and `/_relay`    | Only code from the pinned release; edits are data    |
| preview | Private renders of edited pages                 | Nothing: pages run without scripts                   |
| runner  | Frames for modified systems, on a separate site | Nothing: each frame gets one checked channel         |
| auth    | GitHub sign-in and pull requests                | Nothing a client claims: it revalidates every change |

Local origins are defined in `os/boot/node/site-worker/origins.ts`.

## Today

The release boots a Rust/WASM kernel and filesystem as processes. The package lock pins their compiled artifacts. Browser firmware loads and checks the runtime plan and program records; every process, the kernel included, runs in its own host Worker. TTY and its transcript state are one Rust package. Node builds the CV by starting the same distro and running its check and build commands. Python runs development and release tooling.

Release verification and package selection, metadata validation, dependency resolution, installation planning,
module linking, executable graph selection, and declared import checks run in Rust packages. TypeScript keeps
structural type descriptions and adapters for TOML decoding, module parsing, Fetch, and browser storage. Preview
session, generation, path, expiry, host route, response header, and link attribute rules run in Rust; its TypeScript
adapter applies Cache Storage effects, parses HTML with parse5, and handles Service Worker events and responses. The JSON
Schema files in `os/srv/site/schema` are the content contract that `site-build` validates against. Shared path and directory-name ordering, canonical JSON, terminal, MIME, log-buffer, and watchdog rules run in the Rust core
package; its adapter in `os/usr/lib/runtime/core` translates browser-safe values to and from that contract and supplies
timer and ping effects. Kernel process state also decides whether a startup deadline still applies; TypeScript supplies the timer
and performs host cleanup. Host memory and deadline rules are parsed and selected by the Rust
kernel from the system TOML contract. Filesystem transactions keep their revision, snapshot bytes, and edit list in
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
`os/usr/lib/runtime/kernel/composition.ts`; the kernel's process state is created fresh on each boot rather than
restored.

The browser desktop supports terminal commands, editing, a private preview, change export and reset. Internal page links navigate within the CV workspace while the desktop stays running. The browser test covers this flow and session reload in Chromium and WebKit. Current gaps include modified-system reboot, window apps (`app@1` open, close and event) and the separate runner and auth services.

The display only draws: it holds no settings, bindings or lists. wm provides `window@1`, reads `/etc/wm.toml` and
`~/.config/wm.toml` (`wm reload` applies them), and owns workspaces and the keys the display claims for it; a `[bind]`
entry maps a key to `focus`, `workspace`, `close`, `exec` (start a program with no window) or `open` (start it in a
window). The picker is an ordinary session program that Alt+Space execs: `picker.toml` names the paths it lists,
choosing a file opens it in `edit`, and `pick` runs it to print the chosen path. It also lists the app records in
`/usr/share/applications`; an app whose `package.toml` sets `graphical` is meant to open in its own window (window apps are a gap above), any
other runs as
`sh <command>` in a terminal that closes when it exits. wm and picker run as an adapter whose implementation is the
package that provides `window@1` or `picker@1` in the visitor's `/etc/packages.lock`. `pkgm install` of a package
that is not an app swaps that provider in the visitor's lock and keeps the release's under `replaced`; `pkgm remove`
puts it back. Only the interfaces of components declared with `provides` can be swapped, so the base (kernel, fs,
core and pkgm) cannot. The loader reads the lock each time such a component starts, so a swapped picker runs from the
next Alt+Space. When the lock names a new wm, the kernel stops the running one and restarts it from the new provider;
the display keeps each window's contents by process, so programs keep running through the swap. A swapped server
that cannot start is removed with `pkgm remove` and the release's runs instead; one that starts and then crashes is
restarted again. Every other package in `os/etc/distro.toml` is a choice.

Picker lives in its own repo, `topsinoty/topsi-dmenu`, and installs from its `[sources]` entry. Its repo carries its own
build and release script; only this repo's check compares the types of packages still in `packages/` with their
contract.
