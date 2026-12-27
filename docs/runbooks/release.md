---
type: task
---

# Publish a package release

Publish one exact version of a package built in this repository, under `modules/`, from a protected tag.

A package kept in its own repository, `topsinoty/topsi-<id>`, is released there instead: tagging `v<version>` runs
its workflow, which publishes the release to `https://topsinoty.github.io/topsi-<id>/<version>/` and to its GitHub
release.

## Prerequisites

- The version is bumped and locked ([Lock package changes](lock-packages.md)).
- The tag has never been used.

## Tag the commit

Tag the commit `package-{id}@{version}` and push the tag.

## Wait for the workflow

`.github/workflows/package-release.yml` runs `pnpm check` and `pnpm package "<tag>"`, then publishes the artifact: its manifest, its
image and one bundle per contract it names (M02).

## Check it works

- `pkgm install <url>` with the URL of that artifact succeeds.

## Troubleshooting

- A bad release cannot be replaced: tags and published files are never reused. Publish a new version and lock it.

## See also

- [Core](../spec/CORE.md)
- [Lock package changes](lock-packages.md)
