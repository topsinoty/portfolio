# topsinoty.com

A CV published as plain HTML that boots, on request, into a small operating system running in the browser.
Visitors can edit their own copy of the files that produce it.

## Install

Requires [mise](https://mise.jdx.dev), Rust 1.99.1 and Python 3.12. Node and pnpm versions are pinned in `package.json`, and Smithy CLI in `mise.toml` (`mise install`).

```sh
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm install --frozen-lockfile
```

## Usage

```sh
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm dev     # build and serve the site locally
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm check   # run every check
```

## Documentation

`pnpm docs` serves the docs with MkDocs, including the specification, the glossary and a list of every package drawn from the code.

- [Home](docs/index.md): what this is and where to start.
- Getting started: [Run it locally](docs/runbooks/local-dev.md), [Use the system](docs/runbooks/use-the-system.md),
  [Write an app](docs/runbooks/write-an-app.md).
- Specification: [`spec/`](spec/README.md), the only home for the system's contracts, rules and words.
- How it works: [Foundation](docs/foundation.md), [Architecture](docs/architecture.md).
- Contributing: [Conventions](docs/conventions.md), [Testing](docs/testing.md).
