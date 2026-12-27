---
type: task
---

# Lock package changes

Pin the exact artifacts of changed packages, so browsers and CI install what was tested. Do this after committing a
change under `modules/`, or to take a new release of a package kept in its own repository.

## Prerequisites

The package change is committed, and `pnpm check` passes.

## Bump the version

If the package's behaviour or interface changed, bump its `version` in `package.toml` and in its entry in
`os/etc/packages.toml`. A package leaving stub status moves from `0.0.1` to `0.1.0` or later. If its contract changed, revise it in `spec/`
first.

For a package kept in its own repository, change its pin in `[sources]` of `os/etc/packages.toml` instead.

## Write the locks

Run `pnpm lock`, or `pnpm lock update` to download every source again. Inside the OS, `pkgm lock` writes the same
files to `/var/lib/pkgm/`.

## Review and commit

1. Read the diff of `os/var/lib/pkgm/` (`meta.json`, `boot.lock` and `build.lock`).
2. Run `pnpm check`.
3. Commit the locks on their own.

## Check it works

`pnpm check` passes on the committed tree.

## Troubleshooting

- `SOURCE_CHANGED`, `STALE_LOCK`: run `pnpm lock` again.
- To undo, `git revert` the lock commit and lock again from the earlier package commit.

## See also

- [Publish a package release](release.md)
- [Deployment](../spec/DEPLOYMENT.md)
