---
type: task
---

# Build and publish a package release

**Purpose.** Publish one release of a module (core, kernel or pkgm) from a protected tag. A package kept in its own
repository, `topsinoty/topsi-<id>`, is released there by tagging `v<version>`: its workflow publishes `package.wasm`,
`package.toml` and any brought WIT to `https://topsinoty.github.io/topsi-<id>/<version>/` and to its GitHub release.

**When.** A package is ready for a new exact version.

**Prerequisites.** The version is bumped and locked (`lock-packages.md`). The tag has never been used.

**Steps.**

1. Tag the commit `package-{id}@{version}` and push the tag.
2. `.github/workflows/package-release.yml` runs `pnpm check`, then `pnpm package "<tag>"`, and publishes
   the built component with its `package.toml` (naming `wasm` relative to it) and the WIT of any interface it brings.

**Verify.** `package.toml` validates against `os/share/schemas/release.schema.json` and names the published
component, and `pkgm install` of its URL succeeds.

**Roll back.** Tags and files are never reused or replaced. Publish a new version and lock it.
