---
type: reference
---

# Conventions

How code, types, packages, dependencies, docs and commits are written. The keywords MUST, MUST NOT, SHOULD and MAY
follow RFC 2119. Lint enforces what it can (`config/eslint.ts`, `config/boundaries.ts` and `config/no-comments.ts`),
`pnpm check` enforces the docs' vocabulary, and review checks the rest.

## Code

- **Native first.** Code MUST use native APIs before writing a helper: `Array.fromAsync`, Iterator helpers ending
  in `.toArray()`, `Promise.withResolvers`, `structuredClone`, `Uint8Array.toBase64`/`fromBase64`, `URL`,
  `Response`, `AbortSignal.timeout` and `Intl`. A helper that wraps a native API MUST have a reason the native API
  cannot meet.
- **Libraries before helpers.** Where no native API fits, code SHOULD use a widely used, maintained library
  (RPC, argument parsing, components) instead of its own ([Dependencies](#dependencies)).
- **Classes for stateful owners.** A part that holds state behind methods, such as the loader, the journal or a
  transcript, MUST be a class. Pure transforms MUST stay functions. A closure factory MUST NOT stand in
  for a class.
- **Dependency injection.** Code SHOULD use ports and adapters. A component declares the smallest structural contract
  it needs, and concrete drivers and configuration are supplied where the part is composed.
- **One implementation.** Before writing a behaviour, search for it, not only for its name. Extend the existing code
  or move it to its owner.
- **The owner is the folder.** Each part is one folder: `os/boot/<part>/`, `os/lib/<part>/` or `modules/<x>/`.
  Import direction is enforced by `config/boundaries.ts` and Cargo.
- **Restructure first.** When the current structure would force duplication or a workaround, restructure first, in
  its own commit.
- **Separate names, not modes.** A caller that needs different behaviour MUST get a separately named function, not a
  boolean mode flag, predicate overload or one-line wrapper.
- **No guards against the client.** Code MUST NOT add origin checks, limits, hash checks or duplicate guards whose
  only purpose is to defend the system from its own client ([Trust](foundation.md#trust)). The limits the profile
  declares and the content pins the boot plan trusts are the specification's, not guards, and code MUST enforce them.
- **No compat fallbacks.** Code MUST NOT keep fallbacks or migrations for old sessions, records or formats.
- **Named places.** Code MUST ask the Files service for a place in the filesystem layout and MUST NOT write `/home/…`,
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
  use. Total TypeScript Reset applies everywhere.

## Packages

- A package in `modules/` MUST hold no TypeScript; `pnpm check` refuses `.ts` there.
- Code SHOULD stay with the owner that coordinates it. Split a package only when a consumer needs its own versioned
  contract.
- Host code and packages MUST be typed against the projection the build generates from the contracts in `spec/`,
  never against a package's build, and `pnpm check` refuses a stale projection.
- Host code MUST reach a module only through a contract it exports, linked by the Loader (L01–L10). A package's host
  adapter lives in `os/` with its owner.
- Import distro modules from the OS root, for example `~/lib/command`. Runtime paths such as `/bin/pkgm.ts` are
  filesystem paths.

Artifacts, manifests and pins are specified in [Core](spec/CORE.md) (M01–M05). Lock changes follow
[Lock package changes](runbooks/lock-packages.md).

## Dependencies

Every line written is a line maintained. Before writing a parser, validator, differ, archiver, RPC layer or formatter,
use a native API or an installed dependency (see `package.json`). A new library MUST be widely used, maintained,
small, permissively licensed and free of install scripts. There MUST NOT be a second library for something an
existing one does. Display components use Lit.

## Scripts

TypeScript is a host adapter only and MUST NOT own package logic. Tooling is written in Python where the whole job is
Python (`scripts/links.py`, `scripts/spec.py`, `scripts/vocabulary.py` and the MkDocs hook), and otherwise as TypeScript commands of
`scripts/cli.ts`, or as a script run on its own (`scripts/check.ts`, `scripts/wasm.ts`). No Python script only starts TypeScript. `scripts/wasm.ts` builds each package in `modules/` and
transpiles it for the browser.

## Docs

The docs live in `docs/` at the repository root and cover the whole repository. They are CommonMark in Git, served
by `pnpm docs` with MkDocs and Material (`mkdocs.yml`), with Python dependencies pinned in `docs/requirements.txt`.

- **One topic type per file,** declared in YAML front matter (`type: concept | reference | task`), after DITA:
  - A concept explains what and why, and states no requirements.
  - A reference is a table drawn from the code or the ontology. Contracts and rules are the specification's.
  - A task is one procedure, written like an ArchWiki or Next.js guide: an opening paragraph that says what it does
    and when to use it, then `## Prerequisites`, each step under its own `##` heading starting with a verb, `## Check
it works`, `## Troubleshooting` when there is something to troubleshoot, and `## See also`.
- **Requirements live in the specification.** Every rule the system MUST follow is a rule in `spec/`, with its ID
  and acceptance check. Docs cite the ID and MUST NOT restate the rule. A rule the specification lacks is added to it
  first, as a revision.
- **Words live in `docs/ontology.ttl`,** which holds the specification's terms with its definitions, as an OWL 2 vocabulary in Turtle that imports DOLCE-UltraLite (DUL). Each term
  is an `owl:Class` under a DUL class with a `skos:prefLabel` and a `skos:definition`. `skos:hiddenLabel` lists words
  that MUST NOT stand for the term, and the only relations are `dul:isPartOf` and `dul:hasRole`. The ontology holds no
  folders and no owners. `pnpm check` parses it with rdflib (`scripts/vocabulary.py`) and refuses a term without a
  DUL class, label or definition, and a doc that uses a hidden label outside code. Docs link to a term and MUST NOT
  redefine it.
- **Structure is drawn, never written.** `docs/graph.py` builds the system diagram from TypeScript imports
  (dependency-cruiser), `cargo metadata` and the locks. `docs/pages.py` draws the package list from the locks.
  `docs/hooks.py` adds it, the glossary and the specification's pages to the site.
  `pnpm check` runs `mkdocs build --strict` and fails when it cannot build.
- **Examples** live in `docs/examples/`, one folder per app with `ts/`, `py/` and `rust/`.
- **`README.md`** says what the project is, how to install and use it, and links to the docs.
- **`AGENTS.md`** files hold one-line rules and references only, because they are sent with every request.
- The [specification](spec/README.md) specifies behaviour completely enough to rebuild the system. Code that changes
  a message, failure, limit, timing or format changes the specification first.
- A doc MUST NOT copy data the code derives or generates, such as versions, pins, lock contents or dependency lists;
  it names the source.
- Docs describe the specified system, never where the code still differs from it. History belongs in Git.
- When restructuring, discard only duplicates, derivable lists and text verified obsolete against the code.
- An allowlist of existing violations, such as the `max-lines` list in `config/eslint.ts`, only shrinks.

## Commits and review

- Treat every change as unproven, including your own. Read the whole diff, including locks and generated files.
- A commit message is one plain sentence describing the effect, with no body and no tool attribution.
- Open a pull request only when asked.

## See also

- [Testing](testing.md)
- [Written and generated files](write-by-hand.md)
- [Specification](spec/README.md)
