# topsinoty.com

A CV published as plain HTML that boots, on click, into a small operating system running in the browser. Visitors
can edit their own copy, rebuild the CV and propose changes back.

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

- [Foundation](os/usr/share/doc/topsinoty.com/foundation.md): what the system is and why.
- [Architecture](os/usr/share/doc/topsinoty.com/architecture.md): where the code lives.
- [Requirements](os/usr/share/doc/topsinoty.com/requirements.md): what it must do.
- [Conventions](os/usr/share/doc/topsinoty.com/conventions.md) and [testing](os/usr/share/doc/topsinoty.com/testing.md): how to work here.
- [Design](os/usr/share/doc/topsinoty.com/design.md): visual language.
- [Runbooks](os/usr/share/doc/topsinoty.com/runbooks/): procedures.
