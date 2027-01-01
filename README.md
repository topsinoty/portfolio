# topsinoty.com

A CV published as plain HTML that boots, on request, into a small operating system running in the browser.

## Install

Requires [mise](https://mise.jdx.dev) and [rustup](https://rustup.rs). Go, TinyGo, golangci-lint, Smithy CLI and uv are pinned in
`mise.toml`, Node and pnpm in `package.json`, and Rust in `rust-toolchain.toml`.

```sh
mise install
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm install --frozen-lockfile
```

The install also generates the contracts and builds every module, so a fresh clone holds only files written by hand.

## Usage

```sh
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm dev     # build and serve the site locally
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm check   # run every check
```

## Documentation

`pnpm docs` serves the docs with MkDocs, including the rules, the contracts, the glossary and a system diagram drawn from the code.

- [Home](docs/index.md): what this is and where to start.
- Getting started: [Run it locally](docs/runbooks/local-dev.md), [Write an app](docs/runbooks/write-an-app.md).
- Rules and contracts: [Rules](docs/rules/index.md), what the system must do and where each contract lives.
- How it works: [Foundation](docs/foundation.md), [Architecture](docs/architecture.md).
- Apps: [oscli](https://github.com/topsinoty/oscli) makes, checks and packs one, without this repository.
- Contributing: [Conventions](docs/conventions.md), [Testing](docs/testing.md).
