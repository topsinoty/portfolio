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
- **The owner is the folder.** Each part is one folder: `os/boot/<part>/` or `modules/<x>/`.
  `config/boundaries.ts` and `pnpm check` enforce the import direction.
- **One shape per module.** See [Shape of a module](#shape-of-a-module).
- **Restructure first.** When the current structure would force duplication or a workaround, restructure first, in
  its own commit.
- **Separate names, not modes.** A caller that needs different behaviour MUST get a separately named function, not a
  boolean mode flag, predicate overload or one-line wrapper.
- **No guards against the client.** Code MUST NOT add origin checks, limits, hash checks or duplicate guards whose
  only purpose is to defend the system from its own client ([Trust](foundation.md#trust)). The limits the profile
  declares and the content pins the boot plan trusts are rules, not guards, and code MUST enforce them.
- **No compat fallbacks.** Code MUST NOT keep fallbacks or migrations for old sessions, records or formats.
- **File size.** Aim for about 150 lines, and split by responsibility rather than by line count. Lint refuses more
  than 300, or 100 for Python under `scripts/`.
- **Forbidden by lint:** type assertions and casts, non-null `!`, regular expressions, comments, inline suppressions,
  direct console calls (write to the journal), `null`, and `.then`/`.catch` chains.
- **Invariants become checks.** A rule that can be a test, lint rule or CI check SHOULD become one, and its prose
  shrinks.

## Go style

`modules/boot/loader/staging.go` is the example to follow.

- **One step, one paragraph.** A blank line separates the steps of a function. One comes before every `if`, `for`,
  `switch` and `return` that follows another statement, and after every statement that spans several lines.
- **One case, one paragraph.** In a `switch` that answers operations, a blank line separates the cases, and a case
  that only makes a call and returns its result keeps those two lines together.
- **One field, one line.** A literal with three or more fields MUST be written one field per line, and so MUST a call
  that does not fit in 110 columns.
- **One name, one line.** Unrelated values MUST NOT share an assignment, as in `a, b := x, y`.
- **Types, not maps.** Data with known fields MUST be a struct, not a `map[string]any`.
- **Named conditions.** A condition with more than three parts MUST get a name, as a variable or a method such as
  `profile.met()`.
- **Named constants.** Paths, limits and messages used by a tool SHOULD be constants at the top of the file.
- **A search is a function.** It returns what it found and whether it found it.
- **Call, then handle the failure.** A caller MUST NOT check first what the function it calls refuses anyway. The check
  lives once, in the function that owns the rule, and the caller passes the failure on. An id that names nothing is
  `MISSING` from the lookup, not `INVALID` from a check before it.
- **A failure is an `error`.** A contract's reasons, such as `values.Missing`, are Go errors: return them, check them
  with `errors.Is` and combine them with `errors.Join`. Only `wire` in `topsi-lib` turns one into the contract's
  type, so a module in another language sees the contract and never Go.
- **No failure that cannot happen.** Encoding our own structs cannot fail, so its error is not handled.

## Shape of a module

A module is one folder that reads on its own, as if it were its own repository. A reader MUST be able to see three
things without rebuilding them in their head: who owns the state, what an operation does and in which order, and what
each boundary keeps apart.

- **A boundary has a meaning.** A folder, package or interface MUST keep something apart that a reader or a test can
  name, such as behaviour from storage. A folder that only repeats its parent's name, an interface with nothing to
  swap and a helper that hides one line MUST NOT exist. Moving code between files is not an improvement by itself.
- **State has one owner.** A module that holds state MUST hold it in one type with a constructor, and only that type's
  methods change it. State MUST NOT be spread over package variables.
- **An operation reads in order.** Identify the caller, resolve, authorize, validate, execute, persist, publish: the
  steps an operation needs, in that order, in one function. New state MUST be published only after it is persisted.
- **A name says what happens.** `open`, `locate`, `live` or `handle` alone does not. Name the thing and the effect.

A module with state and rules of its own has this shape, with `topsi-fs` as the example:

| Place                | Holds                                                                                    | MUST NOT                                                       |
| -------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `main.go`            | The assembly: it creates the adapters and the core and connects them                     | Decide anything                                                |
| `core/`              | The state, its invariants, the operations, and the ports it needs, in the module's terms | Import `adapters/` or generated contracts, or know a wire form |
| `adapters/`          | Exports, storage, encoding and caller identity: contracts turned into the core's terms   | Hold module state or decide what an operation does             |
| `test/`              | The Go tests of the core, with its ports faked                                           | Need a name exported for the test alone                        |
| `modules/<x>/` files | The manifest, the contracts and the authority rules                                      |                                                                |

- A module that only passes calls on, or whose state is one value, such as `topsi-reset`, `topsi-journal` or `topsi-terminal`, stays one
  package: `main.go` and a file for each concern. It gets a `core/` when it gets rules worth testing alone.
- `modules/boot/loader` is a second core inside the bootloader, and follows the rules for `core/`.
- `topsinoty/topsi-lib` holds the Go code that a Go module needs: failures, the conversion to and from the bindings, and the
  check of outside data. A module in another language never needs it. A type that one or two modules use MUST stay in
  them.
- No module may import another, or know which language it is written in. What modules share is a contract. A provider
  that holds nothing, such as `topsi-libauthpol`, MAY be joined into the component that calls it: the caller names its
  contract under `libraries` in its manifest, and the build joins them.

`pnpm check` enforces the import direction with `depguard` (`config/golangci.yaml`) and `scripts/check/check.py`. Review
checks the rest.

## Types

- **Derive, don't restate.** Use `z.infer` from the schema, `ReturnType`, `Parameters`, `Pick`, `Omit`, indexed
  access and `satisfies`. A shape MUST be written once.
- **Shapes live with their owner.** A part's types and schemas live in its own folder, so implementation files hold
  behaviour only. A types file shared by several owners has no owner and MUST be split.
- **One declaration per statement.** Lint enforces `one-var`.
- **Immutability on the type.** Write `Readonly<{ … }>` and `ReadonlyArray<T>`, not `readonly` on every member.
- **Narrow needs.** A module MUST declare in its manifest exactly the operations it calls.
- **Outside data is `unknown`.** Network, storage, JSON and messages MUST be parsed by a schema (zod/mini) before
  use. Total TypeScript Reset applies everywhere.

## Packages

- A package in `modules/` MUST hold no TypeScript; `pnpm check` refuses `.ts` there.
- Code SHOULD stay with the owner that coordinates it. Split a package only when a consumer needs its own versioned
  contract.
- Host code and packages MUST be typed against the bindings the build generates from the contracts,
  never against a package's build.
- Host code MUST reach a module only through a contract it exports, linked by the Loader (L01–L10). A package's host
  adapter lives in `os/` with its owner.
- Import host code from the OS root, for example `~/boot/platform/kernel`.

Artifacts, manifests and pins follow the [contract and module rules](rules/contracts.md) (M01–M05).

## Dependencies

Every line written is a line maintained. Before writing a parser, validator, differ, archiver, RPC layer or formatter,
use a native API or an installed dependency (see `package.json`). Code that needs a library SHOULD add it, above all
where it removes hand-written code. A new library MUST be widely used, maintained, permissively licensed and free of
install scripts. There MUST NOT be a second library for something an existing one does.

Go code MUST check outside data with `validator` tags on the struct it is read into, not with a condition per field.
`input` in `topsi-lib` holds the one validator, with `input.TOML` and `input.JSON`, which read, refuse unknown keys
and check in one call. The struct that is read SHOULD be the one the code uses, not one copied into it.

Contract results are turned into Go values and back only by `wire` in `topsi-lib`. A handler returns its value and an
`error`. `wire.Take` opens a result that was received, and `wire.Answer` or `wire.Done` makes the one to return.

## Scripts

TypeScript is a host adapter only and MUST NOT own package logic. Tooling is written in Python where the whole job is
Python, and otherwise as a TypeScript script run on its own. No Python script only starts TypeScript. `scripts/` has one folder per job:

- `contracts/` generates everything built from the Smithy files. `bind.py` writes the Go of a module's own repository.
- `build/` fetches the pinned modules, builds the bootloader and `tools/`, the policy and `dist/`.
- `check/` holds the gate and the evidence report, which run the same test commands.
- `docs/` holds the MkDocs hook and what it draws.

A script MUST NOT repeat what an installed tool does, and MUST NOT exist only to check another script. `tools/topsi` is the command an app's author uses, and the build packs each module and writes each contract with the same code. `tools/transpile` ships with the running OS: the
browser host uses it to turn each image into a module it can run. The build uses the same code.

## Docs

The docs live in `docs/` at the repository root and cover the whole repository. They are CommonMark in Git, served
by `pnpm docs` with MkDocs and Material (`mkdocs.yml`), with Python dependencies pinned in `scripts/docs/requirements.txt`.

- **One topic type per file,** declared in YAML front matter (`type: concept | reference | task`), after DITA:
  - A concept explains what and why, and states no requirements.
  - A reference is a table drawn from the code or the ontology. A rule page holds the rules.
  - A task is one procedure, written like an ArchWiki or Next.js guide: an opening paragraph that says what it does
    and when to use it, then `## Prerequisites`, each step under its own `##` heading starting with a verb, `## Check
it works`, `## Troubleshooting` when there is something to troubleshoot, and `## See also`.
- **Requirements live in `docs/rules/`.** Every rule the system MUST follow is there, with its ID and acceptance check. Other
  docs cite the ID and MUST NOT restate the rule. A missing rule is added there first.
- **Words live in `docs/ontology.ttl`,** which holds the system's terms, as an OWL 2 vocabulary in Turtle that imports DOLCE-UltraLite (DUL). Each term
  is an `owl:Class` under a DUL class with a `skos:prefLabel` and a `skos:definition`. `skos:hiddenLabel` lists words
  that MUST NOT stand for the term, and the only relations are `dul:isPartOf` and `dul:hasRole`. The ontology holds no
  folders and no owners. `pnpm check` parses it with rdflib (`scripts/docs/vocabulary.py`) and refuses a term without a
  DUL class, label or definition, and a doc that uses a hidden label outside code. Docs link to a term and MUST NOT
  redefine it.
- **Structure is drawn, never written.** `scripts/docs/graph.py` builds the system diagram from TypeScript imports
  (dependency-cruiser) and Go imports (`go list`). It also places it on a page.
  `scripts/docs/hooks.py` adds that page, the glossary and the contract reference to the site.
  `pnpm check` runs `mkdocs build --strict` and fails when it cannot build.
- **`README.md`** says what the project is, how to install and use it, and links to the docs.
- **`AGENTS.md`** files hold one-line rules and references only, because they are sent with every request.
- Code that changes a message, failure, limit, timing or format changes its rule or contract first.
- A doc MUST NOT copy data the code derives or generates, such as versions, pins, lock contents or dependency lists;
  it names the source.
- Docs describe the system as the rules define it. Where the code still differs is listed only in
  [Architecture, Today](architecture.md#today). Plans and history do not go in the repository.
- **Generated files are not in Git.** A lock file is the exception, because it pins what an install downloads.
- When restructuring, discard only duplicates, derivable lists and text verified obsolete against the code.

## Commits and review

- Treat every change as unproven, including your own. Read the whole diff, including locks.
- A commit message is one plain sentence describing the effect, with no body and no tool attribution.
- Open a pull request only when asked.

## See also

- [Testing](testing.md)
- [Written and generated files](write-by-hand.md)
- [Rules](rules/index.md)
