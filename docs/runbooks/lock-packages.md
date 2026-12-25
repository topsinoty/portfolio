---
type: task
---

# Lock package changes

**Purpose.** Pin the artifacts of changed packages so browsers and CI install exactly what was tested.

**When.** After committing a change under `modules/`, or to take a new release of a package kept in its own
repository (change its pin in `[sources]`, then run `pnpm lock update`).

**Prerequisites.** The package change is committed and `pnpm check` passes.

**Steps.**

1. If the package's behaviour or interface changed, bump its `version` in `package.toml` and the same entry in
   `os/etc/packages.toml`. A package leaving stub status moves from `0.0.1` to `0.1.0` or above. Keep its
   interface in `os/share/interfaces/{name}@{major}.wit` in step, and run `pnpm contracts` to refresh
   `os/share/interfaces/types/{name}@{major}/`.
2. `pnpm lock`. In the OS, `pkgm lock` writes the same files to `/var/lib/pkgm/`.
3. Read the diff of `os/var/lib/pkgm/` (`meta.json`, `boot.lock`, `build.lock`).
4. `pnpm check:locks`.
5. Commit the locks on their own.

**Verify.** `pnpm check:locks` passes on the committed tree.

**Roll back.** `git revert` the lock commit, then re-run the steps from the earlier package commit.
