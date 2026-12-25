---
type: task
---

# Build and publish a package release

**Purpose.** Publish one package release from a protected tag.

**When.** A package is ready for a new exact version.

**Prerequisites.** The version is bumped and locked (`lock-packages.md`). The tag has never been used.

**Steps.**

1. Tag the commit `package-{id}@{version}` and push the tag.
2. `.github/workflows/package-release.yml` runs `pnpm check`, then `pnpm package "<tag>"`, and publishes
   the built component with its `release.json` (the `package.toml` fields inline and the `wasm` URL).

**Verify.** `release.json` validates against `os/share/schemas/release.schema.json` and names the published
component, and `pkgm install` of its URL succeeds.

**Roll back.** Tags and files are never reused or replaced. Publish a new version and lock it.
