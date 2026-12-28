---
type: concept
---

# Architecture

A map from the [specification](spec/README.md) to the folders that own each part. What a part does, and every rule
it follows, is in the specification; this page only says where it lives and where it runs.

## Two versions, one tree

`os/` is the distro: everything the system runs. `pnpm build` turns it into `dist/`, a folder of static files that
any file server can host. Read as pages, `dist/` is the CV (U01, U02). Enter system loads the presentation adapter,
which starts the kernel Worker; the kernel Worker starts one Worker per domain. The build tooling in `scripts/` runs
only in CI and on a developer's machine.

## Parts

The portable core is Platform, Boot, Kernel with Process, and Loader ([Core](spec/CORE.md)). Everything else is a
service selected by role in the boot plan ([Services](spec/SERVICES.md)).

| Part                    | Owner                                                       | Runs in       |
| ----------------------- | ----------------------------------------------------------- | ------------- |
| Platform                | `os/boot/platform`, mechanisms only                         | Kernel Worker |
| Browser host            | `os/boot/host`: Workers, storage, frames                    | Kernel Worker |
| Presentation adapter    | `os/boot/display`, the only code on the page                | Main thread   |
| Boot controller, Loader | `modules/bootloader`, which `os/boot` only hosts            | Kernel Worker |
| Kernel and Process      | `modules/kernel`, or another kernel the plan names          | Kernel Worker |
| Files                   | `modules/fs`                                                | Own Worker    |
| Display, Session        | `modules/display-server`                                    | Own Worker    |
| DisplayManager          | `modules/display-manager`, or another module the plan seeds | Own Worker    |
| Packages, Catalog       | `modules/pkgm`, also the program that installs              | Own Worker    |
| Journal                 | `modules/journal`                                           | Own Worker    |
| Supervisor              | `modules/supervisor`                                        | Own Worker    |
| Programs                | `modules/pkgm`, `modules/reset` and installed programs      | Own Workers   |

Each process is one Worker, its domain (P06). Processes reach each other only through granted links to contracts in
`spec/` (I01–I07), so holding a link is the permission.

## Profile and plan

The profile and the plan are human-written TOML in `os/etc` (F06, B02). The profile holds the bounds, and the plan names
the kernel, the seeds, the roles to start and the choices. What else this deployment declares is in
[This deployment](deployment.md).

The rest comes from the manifests of the seeds. The bootloader's Derive operation (B10) returns the exact contract of
each role, the module of each choice, and the policy. `scripts/plan.ts` only starts the bootloader and calls it, and the
running system can call the same operation. The policy is kept in Git as `os/etc/policy.json`, so what the system approves
is reviewed. `pnpm check` and `pnpm build` stop when it differs from the manifests, and `pnpm policy` writes it again.

The build puts the plan in `dist/assets/system/`, beside the seeds, the profile, the policy and the contract catalog. The
browser host reads them and passes their contents to Boot Start, so the boot image holds none of them (B02). It also
starts the kernel the plan names and connects it to the bootloader (B09).

## Where a change goes

| Change                                            | Home                                   |
| ------------------------------------------------- | -------------------------------------- |
| Behaviour of the OS, a contract or a word         | A revision of `spec/`, before any code |
| What a command does                               | Its own package                        |
| Public pages: content, schemas, templates, styles | `os/srv/site`                          |
| The bounds, or what starts at boot                | `os/etc/*.toml`                        |
| What a module may do                              | Its manifest, then `pnpm policy`       |
| The CV page builder's pinned artifact             | `scripts/site.toml`                    |
| Build tooling                                     | `scripts/`                             |

## See also

- [Foundation](foundation.md)
- [System](system.md)
- [Specification](spec/README.md)
