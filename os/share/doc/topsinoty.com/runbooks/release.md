# Build and publish a package release

**Purpose.** Publish one package archive from a protected tag.

**When.** A package is ready for a new exact version.

**Prerequisites.** The version is bumped and locked (`lock-packages.md`). The tag has never been used.

**Steps.**

1. Tag the commit `package-{id}@{version}` and push the tag.
2. `.github/workflows/package-release.yml` runs `pnpm check`, then `pnpm package "<tag>"`, and publishes
   `package.zip` (`package.toml` plus the entry) with its `release.json` (id, version, url, sha256, size and,
   optionally, repo and commit).

**Verify.** The published size and SHA-256 match the catalog entry.

**Roll back.** Tags and files are never reused or replaced. Publish a new version and lock it.
