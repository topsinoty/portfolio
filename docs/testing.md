---
type: reference
---

# Testing

Which checks to run, and when a test earns its place. The scripts are defined in `package.json`.

## Checks

Run every check through `mise exec node@26.15.1 pnpm@12.28.0 python@3.12 --`.

| Run                  | When                                         | Covers                                                                                                                                                                                     |
| -------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm check`         | Every change                                 | Rust format and Clippy, types, lint, unused code, CSS, format, package contracts and locks, the specification's Smithy model and derived files, unit tests, docs vocabulary, offline links |
| `pnpm docs`          | Docs changed                                 | Topics, glossary, examples and the system diagram render in the local MkDocs site                                                                                                          |
| `pnpm test examples` | `docs/examples/` changed                     | Every example built in TypeScript, Python and Rust, each in its own folder, with the three versions giving the same results (F03)                                                          |
| `pnpm test system`   | `os/`, boot, a Worker or the desktop changed | The browser OS in Chromium and WebKit, after building the examples: boot, commands, installing and running the examples, reset, reload                                                     |
| `pnpm test site`     | Pages, templates or styles changed           | Public pages at 390, 768 and 1280 px with JavaScript on and off, the pre-entry network boundary, accessibility                                                                             |
| `pnpm test storage`  | `os/boot/workspace` storage changed          | Persistence, read-only tabs, fallback                                                                                                                                                      |
| `pnpm test external` | Optional, online                             | External URLs                                                                                                                                                                              |
| `pnpm test`          | Before a release                             | Every suite above, in order                                                                                                                                                                |

### Setup

- A fresh clone needs the network once. `pnpm install` runs `postinstall`, which builds the components in `modules/`.
  A crate with a `manifest.toml` is packed into `build/artifact.wasm`; the others are transpiled to `build/index.js`.
  A service with a TypeScript twin in `docs/examples/<name>/ts/` is also built with componentize-js and packed
  with the same `manifest.toml`, so the platform tests run the same cases on both (F03).
  After that, the checks run offline. `pnpm check` rebuilds the components its platform tests load.
- `pnpm check` needs Smithy CLI, pinned in `mise.toml`; run `mise install` once. `scripts/spec.py` validates `spec/`,
  regenerates its derived files and fails if any byte changed.
- `pnpm evidence`, after `pnpm check`, runs the Rust and platform tests and files each outcome under every rule ID
  its test name carries, in `build/conformance/`. It fills `report.json` from the spec's template and runs
  `spec/tools/gate.py` on it, which lists every rule still without passing evidence. A test name carries only the
  rules the test checks.
- `pnpm test examples` and `pnpm test system` need `uv`, `cargo` and the `wasm32-unknown-unknown` target. The first
  run downloads `componentize-py`.
- `pnpm test system` needs both Chromium and WebKit. Point it at WebKit with
  `WEBKIT_EXECUTABLE="$PWD/build/webkit/pw_run.sh"`. The suite builds in memory and serves separately from
  `pnpm dev`.

### Reporting results

- Every complete lint run also lints a deliberately invalid sample, proving the gate still rejects.
- Fix a finding rather than suppressing it.
- Keep the full output and real exit status of every check. Never report a pass from truncated output.

## Writing tests

A test is code to maintain, so each one earns its place. Add a test only when all four answers are yes:

1. Does a user, caller or operator see something break when it fails?
2. Does it fail without the change it covers?
3. Is it new? If a test already covers the behaviour, add a case there.
4. Does it test our code rather than the browser, the runtime or a library?

- Don't test wiring, one-line pass-throughs, a library's own behaviour, markup or layout, or how something used to
  work.
- Name a test after the behaviour it checks.
- When behaviour changes or is removed, change or delete its tests in the same commit.
- Before review, revert a fix, confirm its test fails, then restore the fix.
- Assert the parsed result and the state the user sees. Avoid assertions that pass either way, such as a non-zero
  exit alone or a substring that also appears in broken output.
- Record each check as evidence for the spec rule ID it verifies (V01–V04).

## See also

- [Core: release decision](spec/CORE.md)
- [Conventions](conventions.md)
