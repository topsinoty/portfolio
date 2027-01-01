---
type: concept
---

# Architecture

A map from the [rules](rules/index.md) to the folders that own each part. What a part does, and every rule
it follows, is in the rules; this page only says where it lives and where it runs.

## Two versions, one tree

`os/` is the distro: everything the system runs. `pnpm build` turns it into `dist/`, a folder of static files that
any file server can host. Read as pages, `dist/` is the CV (U01, U02). Enter system loads the presentation adapter,
which starts the kernel Worker; the kernel Worker starts one Worker per domain. The build tooling in `scripts/` runs
only in CI and on a developer's machine.

## Parts

The portable core is Platform, Boot, and Kernel with Process. Everything else is a module that the init starts or
that the visitor installs ([Service rules](rules/services.md)).

| Part                 | Owner                                                     | Runs in                     |
| -------------------- | --------------------------------------------------------- | --------------------------- |
| Platform             | `os/boot/platform`, mechanisms only                       | Kernel Worker               |
| Browser host         | `os/boot/host`: Workers, storage, frames, downloads       | Kernel Worker               |
| Presentation adapter | `os/boot/display`, the only code on the page              | Main thread                 |
| Bootloader           | `topsi-boot`, which `os/boot` only hosts                  | Kernel Worker               |
| Kernel and Process   | `topsi-kernel`, or another kernel the plan names          | Kernel Worker               |
| Files                | `topsi-fs`                                                | Own Worker                  |
| Display, Session     | `topsi-display-server`                                    | Own Worker                  |
| DisplayManager       | `topsi-display-manager`, or another module the plan seeds | Own Worker                  |
| Applications         | `topsi-terminal`, and installed applications              | Own Workers, one per window |
| Journal              | `topsi-journal`                                           | Own Worker                  |
| Init, Supervisor     | `topsi-supervisor`                                        | Own Worker                  |
| Programs             | `topsi-pkgm` and installed programs                       | Own Workers                 |

An owner named `topsi-<id>` is a repository of its own, `topsinoty/topsi-<id>`. Its release holds the built module,
what it declares and its contracts, and its remote serves every version. The system, `topsinoty/topsi-os`, names the
release of the host and of each module as `remote/name@version`, and publishes them with their contracts as one folder
and a release of it. The host's remote is `os/boot/site`, which a tag `host-v<version>` publishes to this repository's Pages. The site, `os/srv`, names the system's release it serves. `oscli sync` takes each and records its
SHA-256 in `manifest-lock.json`. The build takes nothing else from a module, so it cannot tell which language one is written in
(F03).

A module's repository holds the Smithy file of every contract it uses, and its code needs only its own language's tools.
The release holds a WebAssembly module, and the build here makes a component of it. The
build refuses a contract that says something else in two places.

Each process is one Worker, its domain (P06). Processes reach each other only through contracts, and only
with the needs their module was staged with (I01, I07).

## Profile and plan

The profile and the plan are human-written TOML (F06). The profile is the host's, `os/boot/profile.toml`, and holds the
bounds. The plan is the system's, the `[plan]` of topsi-os's manifest, and names the bootloader, the kernel, the seeds,
and the init with its arguments (S16). What else this deployment declares is in [This deployment](deployment.md).

What a module may do comes from its manifest: a seed is staged with the needs it declares, so the review of a seed's
manifest is the review of what it may do (K10). The build puts the plan in `dist/assets/system/`, beside the seeds and
the profile. The browser host reads the plan, starts the kernel it names and runs the bootloader with the
addresses of the profile and the seeds, the init and its arguments, giving it Network to read them (B03, B09).

## Where a change goes

| Change                                            | Home                                        |
| ------------------------------------------------- | ------------------------------------------- |
| What the OS must do                               | A rule in `docs/rules/`, before any code    |
| A contract                                        | The `contracts/` of the module that owns it |
| What a command does                               | Its own package                             |
| Public pages: content, schemas, templates, styles | `os/srv/site`                               |
| The bounds                                        | `os/boot/profile.toml`                      |
| What the init starts                              | The plan in `topsinoty/topsi-os`            |
| What a module may do                              | Its manifest                                |
| Which release of a module is built in             | Its version in `topsinoty/topsi-os`         |
| Which release of the system is served             | `os/srv/manifest.toml`                      |
| The CV page builder's pinned artifact             | `scripts/build/site.toml`                   |
| Build tooling                                     | `scripts/`                                  |
| What an app's author runs                         | `oscli`, in `topsinoty/oscli`               |

## Today

Where the code still falls short of the [rules](rules/index.md) or the [foundation](foundation.md). Remove a line when it is
fixed.

### Tooling

- The module repositories, topsi-boot and topsi-os have not published these releases yet, so a clone needs each one's local `site/` as the remote of the same name (`oscli remote add -g kernel ../topsi-kernel/site`).
- Nothing in the setup installs or pins `oscli` for the browser tests; they run whichever is on `PATH`.

### What a visitor cannot do yet

- No program writes a file, so a visitor cannot edit the site's files.
- The page has no button for an installed app. Its name in a terminal opens it.
- There is no Ctrl+C. Closing the window is the only way to stop a program.
- The system needs JSPI. A browser without it, such as Safari, shows the CV without Enter system.
- The system does not boot offline. What pkgm installed resumes from storage, but every power-on fetches the page,
  the kernel, the bootloader, the profile and the seeds from the site, and nothing keeps them in the browser.

### Failure and recovery

- A server that hangs, such as Files, blocks every action that needs it. The action ends with TIMEOUT after
  `transition-ticks`, and nothing restarts the server, because no server can learn its own process and Watch itself.
- Code that cannot be suspended holds the lane until its domain is discarded, at most `transition-ticks`.
- A refused session record stops startup and keeps the saved data. Reset needs a running system, so it cannot help.
- A process call has no deadline (Q04), and a Wait on a live process returns BUSY.
- A file written after the last commit is lost on reload, because Session Restore returns to the committed checkpoint.
- Files does not hold other clients off while it restores (S08).
- A session commit that conflicts puts the files back while programs run, because the session contract cannot say that a
  restart is needed.
- Two installs of the same app at the same moment can both be kept. Installing it once more leaves one.
- The journal keeps its entries, but no operation reads them.
- Files is not told that a process ended, so it keeps that process's working directory until it restarts itself (S07).
- A commit that cannot be shown is reported nowhere, and the page stays as it was until the next commit.
- The browser host always reports exit code 0 for a process. The code of `Program.Run` is in its answer.
- A provider that waits for another service can count as ready too early, because the contract has no better signal.

### Limits

- A staged image stays in the kernel until the epoch ends, because no operation releases it.
- `memoryBytes` reaches the platform but is not applied, so a module that leaks grows until the browser stops it.
- Payloads in flight are bounded per call and by queue length, not in total (Q03).
- Files keeps the whole tree in one record, so it is bounded by the payload limit. Every key typed in a terminal saves the whole tree again.
- A domain keeps every thread it was given until it is discarded.
- Every checkpoint of changed files keeps a whole tree in storage, and nothing releases one.

### Authority

- An approval covers every right an app asks for. A visitor cannot allow some and refuse others.
- An installed app cannot use the platform's own facilities, such as the network, even when it is allowed.
- Files and Session share one store and are kept apart by key names only.
- Replace is refused with BUSY while the old provider holds any exclusive lease.
- Nothing sets a Content Security Policy.

### Code

- `Bounds` in `os/boot/platform/platform.ts` restates a shape the contracts already declare.
- A change to the shared types needs a release of `topsi-lib` and of the modules that use them. The build refuses a difference.
- TypeScript is the only language besides Go that an example proves.
- A contract an app brings can use only its own shapes and the shared ones, not those of a third contract.

## See also

- [Foundation](foundation.md)
- [System](system.md)
- [Rules](rules/index.md)
