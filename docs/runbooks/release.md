# Build and publish a package release

**Purpose.** Publish one package artifact from a protected tag.

**When.** A package is ready for a new exact version.

**Prerequisites.** The version is bumped and locked (`lock-packages.md`). The tag has never been used.

**Steps.**

1. Tag the commit `package-{id}@{version}` and push the tag.
2. `.github/workflows/package-release.yml` runs `npm run check`, then `npm run package -- "<tag>"`, and publishes the
   file with its `release.toml`.

**Verify.** The published size and SHA-256 match the catalog entry.

**Roll back.** Tags and files are never reused or replaced. Publish a new version and lock it.
