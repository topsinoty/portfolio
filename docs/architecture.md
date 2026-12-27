---
type: concept
---

# Architecture

A map from the [specification](spec/README.md) to the folders that own each part. What a part does, and every rule
it follows, is in the specification; this page only says where it lives and where it runs.

## Two versions, one tree

`os/` is the distro: everything the system runs. The build turns it into a release, a folder of files the site
Worker serves. Read as pages, the release is the CV (U01, U02). After Enter system, the same release boots, and the
CV becomes workspace 1 of a running desktop. The build tooling in `scripts/` runs only in CI and on a developer's
machine.

## Parts

The portable core is Platform, Boot, Kernel with Process, and Loader ([Core](spec/CORE.md)). Everything else is a
service selected by role in the boot plan ([Services](spec/SERVICES.md)).

| Part                    | Owner                                        | Runs in       |
| ----------------------- | -------------------------------------------- | ------------- |
| Platform                | `os/boot`, host adapter only                 | Main thread   |
| Boot controller         | A new module that `os/boot` only hosts       | Kernel Worker |
| Kernel and Process      | `modules/kernel`                             | Kernel Worker |
| Loader                  | A new module                                 | Kernel Worker |
| Files, Session, Journal | One module each                              | Own Workers   |
| Packages                | `modules/pkgm`                               | Own Worker    |
| Authorization           | A new module                                 | Own Worker    |
| Supervisor              | A new module                                 | Own Worker    |
| Catalog                 | Served from the build's contract bundles     | Own Worker    |
| Display                 | `os/boot/display`, the only writer to a page | Main thread   |
| DisplayManager          | The package the plan chooses for the role    | Own Worker    |
| Programs                | shell, tty, pkgm, reset and installed apps   | Own Workers   |

Each process is one Worker, its domain (P06). Processes reach each other only through granted links to contracts in
`spec/` (I01–I07), so holding a link is the permission.

## Profile and plan

The profile and the boot plan are human-written TOML in `os/etc` (F06, B02, [Deployment](spec/DEPLOYMENT.md)). The
profile declares the image format, typed calls, pins, clock, threads, interruption, discard and every limit. The plan
names the seeds, the required roles and the module chosen for each.

## Where a change goes

| Change                                            | Home                                                 |
| ------------------------------------------------- | ---------------------------------------------------- |
| Behaviour of the OS, a contract or a word         | A revision of `spec/`, before any code               |
| What a command does                               | Its own package                                      |
| Public pages: content, schemas, templates, styles | `os/srv/site`                                        |
| The profile, the plan and visitor defaults        | `os/etc/*.toml`                                      |
| Package lists and pins                            | `os/etc/packages.toml`; generated `os/var/lib/pkgm/` |
| Build tooling                                     | `scripts/`                                           |

## See also

- [Foundation](foundation.md)
- [System](system.md)
- [Specification](spec/README.md)
