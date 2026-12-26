---
type: reference
---

# Conventions

How code, types, dependencies, docs and commits are written here. The keywords MUST, MUST NOT, SHOULD and MAY follow
RFC 2119. Lint enforces what it can (`config/eslint.ts`, `config/boundaries.ts`, `config/no-comments.ts`), and
`pnpm check` enforces the docs' vocabulary; the rest is checked in review.

## Code

- **Native first.** Code MUST use native APIs before writing a helper: `Array.fromAsync`, Iterator helpers ending
  in `.toArray()`, `Promise.withResolvers`, `structuredClone`, `Uint8Array.toBase64`/`fromBase64`, `URL`,
  `Response`, `AbortSignal.timeout`, `Intl`. A helper that wraps a native API MUST have a reason the native API
  cannot meet.
- **Libraries before helpers.** Where no native API fits, code SHOULD use a widely used, maintained library
  (port RPC, argument parsing, components) instead of rolling its own (see Dependencies).
- **Classes for stateful owners.** A part that holds state behind methods, such as hosts, the loader, the desk, the
  journal or transcripts, MUST be a class. Pure transforms MUST stay functions. A closure factory MUST NOT stand in
  for a class.
- **Dependency injection.** Code SHOULD use ports and adapters. A component declares the smallest structural contract
  it needs, and concrete drivers and configuration are supplied where the part is composed.
- **One implementation.** Before writing a behaviour, search for it, not only for its name. Extend the existing code
  or move it to its owner.
- **The owner is the folder.** Each part is one folder: `os/boot/<part>/`, `os/lib/<part>/` or `modules/<x>/`.
  Import direction is enforced by `config/boundaries.ts` and Cargo.
- **Smallest complete change.** When the current structure would force duplication or a workaround, restructure
  first, in its own commit.
- **Separate names, not modes.** A caller that needs different behaviour MUST get a separately named function, not a
  boolean mode flag, predicate overload or one-line wrapper.
- **No guards against the client.** Code MUST NOT add origin checks, size limits, hash checks or duplicate guards
  whose only purpose is to defend the system from its own client (`foundation.md`, Trust).
- **No compat fallbacks.** Code MUST NOT keep fallbacks or migrations for old sessions, records or formats.
- **Named places.** Code MUST ask the kernel for a place in the filesystem layout and MUST NOT write `/home/…`,
  `~/.local/…` or `/etc/…` paths out.
- **File size.** Aim for about 150 lines, and split by responsibility rather than by line count. Lint refuses more
  than 300, or 100 under `scripts/`.
- **Forbidden by lint:** type assertions and casts, non-null `!`, regular expressions, comments, inline suppressions,
  direct console calls (write to the journal), `null` (except the `missing` result of the filesystem), and
  `.then`/`.catch` chains.
- **Invariants become checks.** A rule that can be a test, lint rule or CI check SHOULD become one, and its prose
  shrinks.

## Types

- **Derive, don't restate.** Use `z.infer` from the schema, `ReturnType`, `Parameters`, `Pick`, `Omit`, indexed
  access and `satisfies`. A shape MUST be written once.
- **Shapes live with their owner.** A part's types and schemas live in its own folder, so implementation files hold
  behaviour only. A types file shared by several owners has no owner and MUST be split.
- **One declaration per statement.** `@endo/module-source` 1.5.0 reads an exported binding as undefined when a later
  declarator in the same statement uses it, so lint enforces `one-var` and bundles skip syntax minification.
- **Immutability on the type.** Write `Readonly<{ … }>` and `ReadonlyArray<T>`, not `readonly` on every member.
- **Narrow needs.** A command or program MUST declare the slice of the system it uses, such as
  `Pick<ProgramContext, "fs" | "stdout">`, never the whole context.
- **Outside data is `unknown`.** Network, storage, JSON and messages MUST be parsed by a schema (zod/mini) before
  use. Total TypeScript Reset applies everywhere; `test/strict-types.ts` proves callers must narrow.

## Packages

- A package MUST be a WebAssembly component and MUST hold no TypeScript; `pnpm check` refuses `.ts` under
  `modules/`. It exports the interface it provides, `os/share/interfaces/{name}@{major}.wit`, whose `instance`
  resource has `create`, `restore`, `step(message) -> effects` and `save`.
- In TypeScript, messages and effects are `{ tag, val }`, with kebab-case tags as jco generates them.
- Host code MUST be typed against an interface, `os/share/interfaces/types/<name>@<major>/`, never a package's build.
  `pnpm contracts` generates it from the WIT alone with jco, and `pnpm check` refuses a stale one. Rust packages generate
  their bindings from the same WIT with wit-bindgen and export through `topsi_core::component!`. At run time
  `@modules/<name>@<major>` loads the build of the locked package that provides that interface: `modules/<id>/build`,
  or for a package kept in its own repo the copy that pkgm installs into `node_modules/@packages/<id>` from the
  release that `pnpm lock` pinned. In the browser the import map resolves it the same way.
- A `[sources]` entry in `os/etc/packages.toml` is keyed by package id and names the URL of a released `package.toml`:
  `id = "<url>"` takes whatever version it serves, and `id = { url = "<url>", version = "<x.y.z>" }` refuses any
  other. pkgm reads only that file and knows no host. List a sourced package in `boot` or `build` by id alone.
  `published` is the URL each package built in this repository is released at, with `{key}` and `{id}` filled in. `os/var/lib/pkgm/meta.json` is generated and MUST NOT be edited.
- Import a package only through the interface it provides, `@modules/<name>@<major>`. Its host adapter lives in `os/` with its owner. Import distro modules
  from the OS root, for example `~/lib/command`. Runtime paths such as `/bin/pkgm.ts` are filesystem paths.
- A package's exports MUST match its interface WIT, and it MUST import only interfaces it declares in `requires` or
  `uses`. pkgm refuses a mismatch at `pnpm check` and at `pkgm install`. The interface TOML keeps
  what WIT cannot say: access, description and port methods.
- **Release format.** A release is the package's `package.toml` (`id`, `version`, `provides`, `requires`, `commands`,
  `read`, `write`, `uses`) with `wasm`, the path of the built component relative to it, and `interfaces`, the folder
  of WIT for the interfaces the package brings. pkgm refuses `MISSING_INTERFACE` when a package needs an interface
  nothing provides, `INTERFACE_CONFLICT` when two define one name differently, and removing a package whose interface
  is still named. Only `core`, `app`, `os`, `program`, `process`, `workspace`, `session`, `packages`, `display` and
  `display-manager` live in `os/share/interfaces`; every other interface comes with its package. There is
  no archive and no hash. The OS transpiles the component at install and never compiles source. It checks only the
  contract; where a package is hosted and how it is built is its publisher's business.
- Lock changes follow `runbooks/lock-packages.md`.

## Dependencies

Every line written is a line maintained. Before writing a parser, validator, differ, archiver, RPC layer or
formatter, use a native API or an installed dependency (see `package.json`). A new library MUST be widely used,
maintained, small, permissively licensed and free of install scripts. There MUST NOT be a second library for
something an existing one does. Display components use Lit.

## Scripts

Package logic and state live behind the `Package` contract, portable across hosts and languages. TypeScript is a
host adapter only and MUST NOT own logic. Python owns repo tooling and Git inspection. Browser bindings are generated
from the package implementation by `scripts/wasm.ts`. Each behaviour has one owner.

## Docs

The docs live in `docs/` at the repository root and cover the whole repository, not only the distro. They are
CommonMark in Git.

- **One topic type per file,** declared in YAML front matter (`type: concept | reference | task`), after
  DITA:
  - concept explains what and why and states no requirements
  - reference holds contracts, rules and tables, with RFC 2119 keywords
  - task is one procedure with the sections Purpose, When, Prerequisites, Steps, Verify and Roll back
- **Words live in `docs/ontology.ttl`,** an OWL 2 vocabulary in Turtle that imports DOLCE-UltraLite (DUL). Each
  term is an `owl:Class` under a DUL class with a `skos:prefLabel` and a `skos:definition`; `skos:hiddenLabel` lists
  words that MUST NOT stand for it, and relations are only `dul:isPartOf` and `dul:hasRole`. It holds no folders and
  no owners. `pnpm check` parses it with rdflib (`scripts/vocabulary.py`) and refuses a term without a DUL class,
  label or definition, and a doc that uses a hidden label outside code. Docs link to a term and MUST NOT redefine it.
- **Structure is drawn, never written.** `docs/graph.py` builds the diagram from TypeScript imports
  (dependency-cruiser), `cargo metadata` and the locks, and `docs/hooks.py` writes it and the glossary into the
  site; `pnpm check` runs `mkdocs build --strict` and fails when it cannot.
- **`pnpm docs`** serves the docs with MkDocs and Material (`mkdocs.yml`). Its Python dependencies are pinned in
  `docs/requirements.txt`. Examples live in `docs/examples/`, one folder per kind with `ts/`, `py/` and `rust/`.
- **Languages for tooling.** Python where the whole job is Python (`scripts/links.py`, `scripts/vocabulary.py`, the
  MkDocs hook), otherwise TypeScript commands of `scripts/cli.ts`. No Python only starts TypeScript.

| Doc                              | Type      | Holds                                                             |
| -------------------------------- | --------- | ----------------------------------------------------------------- |
| `README.md`                      | none      | What this is, install, usage, links                               |
| `AGENTS.md` (root and nested)    | none      | One-line rules and references only; it is sent with every request |
| `docs/foundation.md`             | concept   | Purpose, principles, trust, capabilities                          |
| `docs/architecture.md`           | concept   | How the system is built and who does what                         |
| `docs/design.md`                 | concept   | Visual language and interaction                                   |
| `docs/ontology.ttl`              | reference | The docs' words, their definitions and DUL classes                |
| `docs/hooks.py`, `docs/graph.py` | none      | The MkDocs hook and the diagram drawn from the code               |
| `docs/requirements.md`           | reference | Numbered requirements, each with its check                        |
| `docs/conventions.md`            | reference | This file                                                         |
| `docs/testing.md`                | reference | Which checks to run, and when a test earns its place              |
| `docs/runbooks/`                 | task      | One procedure per file                                            |
| `docs/write-by-hand.md`          | reference | What is written by hand and what is generated                     |
| `docs/examples/`                 | reference | The same apps in TypeScript, Python and Rust                      |

- A doc MUST NOT copy a list the code holds (commands, routes, error codes, versions, tokens); it names the source.
- Docs describe current behaviour and the target; history belongs in Git.
- When restructuring, discard only duplicates, derivable lists and text verified obsolete against the code.
- An allowlist of existing violations, such as the `max-lines` list in `config/eslint.ts`, only shrinks.

## Commits and review

- Treat every change as unproven, including your own. Read the whole diff, including locks and generated files.
- A commit message is one plain sentence describing the effect, with no body and no tool attribution.
- Open a pull request only when asked.
