---
type: concept
---

# Architecture

How the system is built and who does what. Why it exists is in `foundation.md`, what it must do is in
`requirements.md`, and the words the docs use are defined in `ontology.ttl`. The owner of code is its folder, and
`pnpm run docs` draws the parts and their interfaces from the code. Sections describe the target;
"Today" at the end lists where the code still differs.

## Two versions, one tree

- **Static:** the build tooling runs the site build over `os/` and writes a release: pages, `_os/index.json`, the
  tracked tree, package artifacts, plus the `/_build.json` pointer. The site Worker serves it.
- **Stateful:** Enter system starts the boot sequence from that release. The CV becomes workspace 1 of the running
  desktop.

Both read the same tree. `os/` is the distro and holds only what the system runs. The build tooling is Node code that
runs only in CI and on a developer's machine, so it lives in its own top-level folder outside `os/` (name still
open). `scripts/` holds the Python that drives it.

## Boot sequence

Each stage has one owner and hands over to the next. The sequence is the guide to who does what.

1. **Build** (build tooling, ahead of time): outputs the desktop as files (HTML, CSS, JS) next to the CV pages.
2. **Power on** (bootloader): Enter system runs `boot.js`. It loads the kernel into memory, starts it in a host and
   exits. It reads no state, builds no display and wires no services.
3. **Kernel init** (kernel): mounts the filesystem, starts the drivers, runs its checks, then starts the display
   server. Every step writes to the journal.
4. **Display** (display server): first a black screen that streams the journal as it grows, then the desktop drawn
   from the session.

What boot loads, in order: the release index, storage, the runtime plan, the host script, the kernel, the boot-lock
packages (`os/var/lib/pkgm/boot.lock`) and the display styles.

## Layers

| Layer     | Runs on               | Holds                                                         | Never                                        |
| --------- | --------------------- | ------------------------------------------------------------- | -------------------------------------------- |
| Firmware  | The tab's main thread | Bootloader, display server, drivers, loader, hosts, watchdog  | Runs program code, or kernel logic           |
| Kernel    | Its own host          | Processes, router, capabilities, journal, layout, the session | Touches the DOM or holds a program's objects |
| Processes | One host each         | A program with its own globals, ports and state               | Share a host with another process            |

## Processes

- **Host, host runtime, hosts.** A host is a Worker that runs exactly one process. The host runtime is the code inside
  every host that starts the program and hands it its context. Hosts is the firmware's table that opens, pings and
  terminates them. These are three parts with three names, nothing more.
- **One shape.** To its program, every process is Worker-shaped: `postMessage`, `onmessage`, `terminate`.
- **Messages only.** Data crosses processes by structured clone or transfer, never by reference. A process reaches
  anything beyond itself only through a port the kernel handed it. Holding a port is the capability.
- **One program per job.** A program is not split into helper processes to separate privileges; the client is
  trusted, so a split buys nothing.
- **Kernel state** is a store: only the kernel changes it, and it publishes a snapshot plus numbered events.
  `/proc`, `/sys` and the bar read that.

## Programs and commands

A program is what a host runs. A command is a program that parses arguments, one file in `os/bin`. Argument
parsing, the error wording and the program adapter each live in one module of the command part. The shell finds
commands on `PATH`; pkgm registers installed ones. There is no second registry.

## Interfaces and providers

Every interface, `os/share/interfaces/{name}@{major}.wit` plus its TOML, has exactly one provider, the package whose
`package.toml` lists it in `provides`. The kernel routes each call to that provider, and the provider exposes typed methods. Nothing dispatches
interface calls through a table of strings. An interface that needs the page is provided by the display server or a
driver. It does not go through a catch-all main-thread handler.

## Journal

The kernel owns one journal. Every part writes to it through the kernel, the bootloader included, from the moment
the kernel starts. The display server streams it during boot and `/var/log` reads it after. No part keeps its own
log, logger or copy of lines.

## Display

The display server is the only part that touches the page. Its parts (bar, terminal view, windows, dialogs, the
journal screen, the CV workspace) are Lit components. A component renders only from the properties the display
server gives it, taken from the session or the journal. It owns no reactive state, so a reload redraws it exactly.
The compositor, inside the display server, runs the wm package for windows, focus, workspaces and keys, and saves its
part of the session through the kernel.

## Filesystem layout

The kernel names the places: `ROOT`, `CONFIG_DIR`, `STATE_DIR`, `APPS_DIR`, and `USER_HOME`, computed from the user.
It hands them to every process through its contract. No other code writes these paths out; it asks for the name.
Defaults sit in `/etc/*.toml` and the visitor overrides them in `CONFIG_DIR`.

## Packages and installing

pkgm owns packages: locking, installing, removing, listing, and the record of what is installed. The loader asks
pkgm where an installed program is; it does not read pkgm's records itself. There is one install format:
`pkgm install <url>` fetches `<url>/release.json`, which carries the package.toml fields inline and the URL of the
wasm (`conventions.md`, Packages). pkgm checks the component against its contract and shows what it asks for. If
the visitor agrees, pkgm records it.

Each package's `provides` and `requires` form the dependency graph. Every package is a WebAssembly component that
pkgm transpiles with jco, the same code in Node and in the browser. Imports never point upward: the kernel knows
nothing above it, and the site build knows only its input files. Cargo dependencies enforce this, and
`config/boundaries.ts` keeps host code on `@packages/<name>`. A package is an installable artifact: keep code with
the owner that coordinates it, and split only when a consumer needs its own versioned contract.

## Loading

1. The bootloader reads the release index and the runtime plan from the pinned release.
2. For each program the kernel spawns, the loader finds its artifact by path, in the release lock or through pkgm.
3. The loader links the artifact's imports to `data:` URLs of its dependencies and hands the entry to a host.
4. Each step writes a journal line with its size and time.

## Language boundary

Packages own state, decisions and algorithms behind `topsi_core::Package`; Rust is the current choice, not a
requirement. TypeScript owns only host access: DOM, browser storage, message ports, Workers, Fetch and Node
files. A TypeScript adapter sends contract messages to the owner and turns its effects into host actions.
Contract data stays in WIT, interface TOML and package messages. There is never a second TypeScript implementation
of a package's rules.

## Where a change goes

| Change                                            | Home                                                           |
| ------------------------------------------------- | -------------------------------------------------------------- |
| A new word in the docs                            | `docs/ontology.ttl` first, then the docs                       |
| What a command does                               | Its own file in `os/bin`                                       |
| Boot stages                                       | The stage's owner (see Boot sequence)                          |
| Public pages: content, schemas, templates, styles | `os/srv/site`                                                  |
| Defaults the visitor can override                 | `os/etc/*.toml`, overridden in `CONFIG_DIR`                    |
| Package lists and pins                            | `os/etc/packages.toml`; generated `os/var/lib/pkgm/`           |
| A new interface                                   | A definition in `os/share/interfaces` plus its one provider    |
| Build tooling                                     | Its top-level folder (name open); Python drivers in `scripts/` |
| Documentation                                     | `docs/` at the repository root                                 |

## Today

The code still differs from this document in these ways:

- Boot: `os/boot/boot.ts` and `os/boot/browser.ts` do the bootloader's job plus storage, services and desktop
  wiring. `os/boot/log.ts` draws its own boot list. There is no journal yet: `createLogger` serves only the Node
  CLI.
- Interfaces: `os/boot/platform.ts` answers `window@1`, `packages@1` and `session@1` from one table of strings.
  `os/boot/session.ts` is the reset dialog under the name "session".
- Packages: install takes `id source`, fetches a zip and checks size and SHA-256. `bin/pkgm` spawns
  `libexec/pkgm-install`. `os/boot/installed.ts` reads pkgm's records in the loader. Releases, locks, the runtime
  plan and modules carry `{size, sha256}` fingerprints and byte limits.
- Programs: `os/lib/command/program.ts` mixes error types, path expansion, error wording, the program adapter and
  kernel registration. `os/lib/commands` is a second registry.
- Display: parts are hand-built DOM functions, not Lit components.
- Layout: `/home/visitor` and `~/.local/state` are written out in several files.
- Build tooling still lives in `os/boot/node`.
- Guards against the visitor's own client are still in the code: the origin check in `os/boot/host.ts`, the
  duplicate-process and duplicate-host guards, download size limits, and the bound on permission-prompt text.
