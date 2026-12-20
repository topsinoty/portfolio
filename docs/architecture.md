# Architecture

How the code is organised and where a change goes. What the system must do is in `requirements.md`; why it exists
is in `foundation.md`.

## Repository

| Path                 | Holds                                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/<name>/`   | One package each: `package.toml`, `src/` (browser-safe, exported through `src/index.ts`), optional `node/` (Node-only host code, exported through `node/index.ts`), `test/` |
| `os/`                | The editable distribution. On the site and inside the system, `/` is this folder.                                                                                           |
| `scripts/`           | Repo tooling: Python orchestration with thin TypeScript entry points                                                                                                        |
| `test/`              | Cross-package tests and the browser suites                                                                                                                                  |
| `.github/workflows/` | CI                                                                                                                                                                          |

Each package's `provides` and `requires` in `package.toml` are the dependency graph. Each interface's definition is
in `os/usr/share/interfaces/{name}@{major}.toml`.

## Direction of dependencies

```text
apps, tty, shell, prompt, web-editor, wm, desktop ──→ kernel (os@1) ──→ fs ──→ foundation
shell ──→ prompt, through prompt@1 only
tty ──→ the program it shows, through its streams only
site build ──→ snapshots only
```

Nothing points upward. The kernel never knows about the shell, terminal, window manager, editor or apps, and the
site build never knows about the kernel. Any part above the kernel can be replaced without touching it.
`scripts/boundaries.ts` enforces the import rules.

## Where a change goes

| Change                                                               | Home                                                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Behaviour of a part (files, processes, parsing, rendering, releases) | Its package in `packages/`                                                                   |
| What a command does                                                  | Its own file in `os/bin`, `os/usr/bin` or `os/usr/local/bin`, which exports `spec` and `run` |
| Argument parsing shared by commands                                  | `os/usr/lib/command`                                                                         |
| Registering commands with the kernel                                 | `os/usr/lib/commands`                                                                        |
| Boot sequence                                                        | `os/boot`, which only composes packages and commands                                         |
| Public pages: content, schemas, templates, styles                    | `os/srv/site`                                                                                |
| Site build in the browser                                            | `os/usr/lib/site/build`                                                                      |
| Defaults the visitor can override                                    | `os/etc/*.toml`, overridden by `~/.config/*.toml`                                            |
| Package selection and pins                                           | `os/etc/distribution.toml`, `catalog.toml`, `build.lock`, `packages.lock`                    |
| A new interface                                                      | A definition file in `os/usr/share/interfaces` plus a provider package                       |
| Workers (site, preview, runner)                                      | `packages/site-worker`, `packages/preview`, `packages/runner`                                |
| Local servers and builds                                             | `scripts/`                                                                                   |

The system uses its own commands. When boot, the desktop or a host needs what a command does, it calls the function
that command's file exports; it never holds a second version.

## Information and ownership

Published, live and personal information stay apart. A save, build or preview never means published.

| Fact                              | Owner                                  |
| --------------------------------- | -------------------------------------- |
| Release content and build output  | The release (`packages/release`)       |
| Processes, devices, mounts        | The kernel (`packages/kernel`)         |
| Windows, focus, workspaces        | wm (`packages/wm`, `packages/desktop`) |
| Saved revision and storage health | fs (`packages/fs`)                     |
| Unsaved text                      | The editor (`packages/web-editor`)     |

The kernel publishes its state as a snapshot plus ordered events. `ps`, `/proc`, `/sys` and the bar read only that.
The mount table is the kernel's (`packages/kernel/src/mounts.ts`); `mount` prints it.

## Releases

`npm run build` writes `dist/releases/{id}/` (pages, `boot.js`, `build-worker.js`, `_os/index.json`, the tracked
tree and `manifest.json`) and `dist/_build.json`, the only pointer that changes between releases. The ID is computed in
`scripts/tooling/release.ts`; the manifest format and verification are in `packages/release`.

## Origins and trust

| Origin  | Worker                 | Trusts                                                  |
| ------- | ---------------------- | ------------------------------------------------------- |
| site    | `packages/site-worker` | Only code from the pinned release; edits are data       |
| preview | `packages/preview`     | Nothing: renders edited pages with scripts disabled     |
| runner  | `packages/runner`      | Nothing: hosts each app in a sandboxed inner frame      |
| auth    | not yet written        | Validates the exact change and holds GitHub credentials |

Every cross-origin message is parsed by a schema and checked for its sender and instance. A frame cannot choose its
own privileges. Local origins are defined in `scripts/tooling/origins.ts`.
