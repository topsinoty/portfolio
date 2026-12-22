# Lock package changes

**Purpose.** Pin the artifacts of changed packages so browsers and CI install exactly what was tested.

**When.** After committing a change under `packages/`.

**Prerequisites.** The package change is committed and `pnpm check` passes.

**Steps.**

1. If the package's behaviour or exports changed, bump its `version` in `package.toml` and the same entry in
   `os/etc/distro.toml`. A package leaving stub status sets `stub = false` at `0.1.0` or above. Keep its
   exports in `os/usr/share/interfaces/{name}@{major}.toml` in step, and run `pnpm contracts` to refresh
   `os/usr/share/interfaces/types/{id}.d.ts`.
2. `pnpm lock`.
3. Read the diff of `os/etc/catalog.json`, `os/etc/build.lock` and `os/etc/packages.lock`.
4. `pnpm check:locks`.
5. Commit the locks on their own.

**Verify.** `pnpm check:locks` passes on the committed tree.

**Roll back.** `git revert` the lock commit, then re-run the steps from the earlier package commit.
