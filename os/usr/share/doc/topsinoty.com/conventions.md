# Conventions

How code, types, dependencies, docs and commits are written here. Lint enforces what it can (`eslint.config.ts`,
`config/boundaries.ts`, `config/no-comments.ts`); the rest is checked in review.

## Code

- **Native first.** Use the platform before writing a helper: `Array.fromAsync`, Iterator helpers ending in
  `.toArray()`, `Promise.withResolvers`, `structuredClone`, `Uint8Array.toBase64`/`fromBase64`, `URL`, `Response`,
  `AbortSignal.timeout`, `Intl`. A helper that wraps a native API needs a reason the native API cannot meet.
- **Dependency injection.** Use ports and adapters. A component declares the smallest structural contract it needs.
  Supply concrete drivers, implementations and configuration at the composition root. Keep the domain independent of
  browser and Node APIs for I/O, placement and storage.
- **One implementation.** Search for the behaviour, not only the name, before writing it. Extend the existing code or
  move it to the package that owns the concern (`architecture.md`).
- **Smallest complete change.** When the current structure would force duplication or a workaround, restructure
  first, in its own commit.
- **Separate names, not modes.** A caller that needs different behaviour gets a separately named function. Don't add
  boolean mode flags, predicate overloads or one-line wrappers.
- **File size.** Aim for about 150 lines, and split by responsibility rather than by line count. Going past 150 needs
  a reason; lint refuses more than 300, or 100 under `scripts/`.
- **Forbidden by lint:** type assertions and casts, non-null `!`, regular expressions, comments, inline
  suppressions, direct console calls (use the logger in `packages/core`), `null` (except the `missing` result
  of the filesystem), and `.then`/`.catch` chains.
- **Invariants become checks.** A rule that can be a test, lint rule or CI check becomes one, and its prose shrinks.

## Types

- **Derive, don't restate.** Use `z.infer` from the schema, `ReturnType`, `Parameters`, `Pick`, `Omit`, indexed
  access and `satisfies`. A shape is written once.
- **Shapes live apart.** A folder's types go in its `types.ts` and its schemas in `schema.ts`, so implementation
  files hold behaviour only.
- **One declaration per statement.** `@endo/module-source` 1.5.0 reads an exported binding as undefined when a
  later declarator in the same statement uses it, so lint enforces `one-var` and bundles skip syntax minification.
- **Immutability on the type.** Write `Readonly<{ … }>` and `ReadonlyArray<T>`, not `readonly` on every member.
- **Narrow needs.** A command, tool or program declares the slice of the system it uses, such as
  `Pick<ProgramContext, "fs" | "stdout">`, never the whole context.
- **Outside data is `unknown`.** Network, storage, JSON and messages are parsed by a schema (zod/mini) before use.
  Total TypeScript Reset applies everywhere; `test/strict-types.ts` proves callers must narrow.

## Packages

- A package holds no TypeScript. Its only exports are `create(config)` and `restore(state)`, returning an instance
  with `step(message) -> effects` and `save()`; `pnpm check` refuses `.ts` under `packages/`.
- Messages and effects are tagged by key: `{ "read": { … } }`, or a bare string for a variant without data.
- Host code is typed against a package's contract, `os/usr/share/interfaces/types/<name>.d.ts`, never its build.
  `pnpm contracts` writes it from the package's Rust exports and `pnpm check` refuses a stale one. At run time
  `@packages/<name>` loads `packages/<name>/build`, or for a package kept in its own repo the copy that every project
  command installs into `node_modules/@packages/<name>` through pkgm, from the release that `pnpm lock` pinned.
- A `[sources]` entry in `os/etc/distro.toml` is keyed by package id: `id = "<url>"` follows the latest release,
  `id = { url = "<url>", version = "<x.y.z>" }` holds one. A GitHub repo URL resolves through releases tagged with the
  version; any other URL must serve `<url>/<version>/release.json` and `<url>/latest/release.json`. List a sourced
  package in `core` or `build` by id alone. `os/etc/catalog.json` is generated; never edit it.
- Import a package only as `@packages/<name>`. Its host adapter lives in `os/` and reaches it through
  `~/usr/lib/runtime/package` (`ask`, `answer`, `collect`). Import distro modules from the OS root, for example
  `~/usr/lib/command` and `~/usr/bin`. Runtime paths such as `/usr/bin/pkgm.ts` are filesystem paths.
- A package's exports match `os/usr/share/interfaces/{name}@{major}.toml`. `pnpm check:packages` checks them and
  rejects undeclared dependencies.
- A release is one archive, `package.zip` (its `package.toml` plus files), and `release.json`: `id`, `version`,
  `url`, `sha256`, `size`, and optionally `repo` and `commit`. The entry is a built, plain ES module; the OS never
  compiles it. It checks only the hash and the contract; where a package is hosted and how it is built is its
  publisher's business.
- Lock changes follow `runbooks/lock-packages.md`.

## Dependencies

Every line written is a line maintained. Before writing a parser, validator, differ, archiver or formatter, use the
platform or an installed dependency (see `package.json`). Add a library only if it is widely used, maintained, small,
permissively licensed and has no install scripts. Never add a second library for something an existing one does.

## Scripts

Keep the implementation language-agnostic at the boundary: package logic/state lives behind the `Package` contract (portable across hosts/languages; Rust is this codebase's current choice, not a requirement). Consistency matters more than language. TypeScript is a host adapter only (browser DOM, Workers, MessagePorts, fetch/storage, Node/process wiring) and must not own logic. Python owns repo tooling and Git inspection. Browser bindings are generated from the package implementation by `scripts/wasm.py`. Keep each behaviour in one owner.

## Docs

The docs ship in the tree at `/usr/share/doc/topsinoty.com`; `docs/` at the repository root links there. Each fact
has one home, chosen by who reads it:

| Doc                           | Reader                | Holds                                                                          |
| ----------------------------- | --------------------- | ------------------------------------------------------------------------------ |
| `README.md`                   | People arriving       | What this is, install, usage, links                                            |
| `AGENTS.md` (root and nested) | Agents                | One-line rules and references only; it is sent with every request              |
| `docs/foundation.md`          | Everyone              | Purpose, glossary, principles, capabilities                                    |
| `docs/architecture.md`        | Agents and developers | Where code lives and where a change goes                                       |
| `docs/requirements.md`        | Everyone              | Numbered RFC 2119 requirements, each with its check                            |
| `docs/conventions.md`         | Agents and developers | This file                                                                      |
| `docs/testing.md`             | Agents and developers | Which checks to run, and when a test earns its place                           |
| `docs/design.md`              | Anyone touching UI    | Visual language and interaction                                                |
| `docs/runbooks/`              | People operating      | One procedure per file: Purpose, When, Prerequisites, Steps, Verify, Roll back |

- Never copy a list the code holds (commands, routes, error codes, versions, tokens); name the source.
- Runbooks hold steps, not rules. Docs describe current behaviour; history belongs in Git.
- When restructuring, discard only duplicates, derivable lists and text verified obsolete against the code.
- An allowlist of existing violations, such as the `max-lines` list in `eslint.config.ts`, only shrinks.

## Commits and review

- Treat every change as unproven, including your own. Read the whole diff, including locks and generated files.
- A commit message is one plain sentence describing the effect, with no body and no tool attribution.
- Open a pull request only when asked.
