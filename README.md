# topsinoty.com

A CV published as plain HTML that boots, on click, into a small operating system running in the browser. Visitors
can edit their own copy of the files that produce it.

## Install

Requires [mise](https://mise.jdx.dev), Rust 1.99.1 and Python 3.12. Node and pnpm versions are pinned in `package.json`.

```sh
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm install --frozen-lockfile --ignore-scripts
```

## Usage

```sh
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm dev     # build and serve locally
mise exec node@26.15.1 pnpm@12.28.0 python@3.12 -- pnpm check   # the full gate
```

## Documentation

- [Foundation](docs/foundation.md): what the system is and why.
- [Architecture](docs/architecture.md): where the code lives.
- [Ontology](docs/ontology.ttl): every word the docs use. `pnpm docs` serves the docs (MkDocs), the glossary and a diagram
  drawn from the code.
- [Requirements](docs/requirements.md): what it must do.
- [Conventions](docs/conventions.md) and [testing](docs/testing.md): how to work here.
- [Design](docs/design.md): visual language.
- [Runbooks](docs/runbooks/): procedures.
