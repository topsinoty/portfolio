---
type: reference
---

# Testing

Which checks to run, and when a test earns its place. The scripts are defined in `package.json`.

## Checks

Run every check through `mise exec node@26.15.1 pnpm@12.28.0 python@3.12 --`.

| Run          | When                                          | Covers                                                                                                                                                                                                                            |
| ------------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check` | Every change                                  | Rust format and Clippy, Go format, vet and lint, types, lint, unused code, CSS, format, the specification's Smithy model and its changes since the last release, unit, service and platform tests, docs vocabulary, offline links |
| `pnpm docs`  | Docs changed                                  | Topics, glossary and the system diagram render in the local MkDocs site                                                                                                                                                           |
| `pnpm test`  | `os/`, pages, a Worker or the desktop changed | The browser suites in Chromium against `dist/` on a static file server: the CV without scripting and before entry, entering, using and reloading the desktop, Workers                                                             |

### Setup

- A fresh clone needs the network once. Run `mise install`, then `pnpm install`. Its `postinstall` generates the files
  derived from `spec/`, the contracts and their Go bindings, builds every component in `modules/` and `tools/`, and
  derives the policy. After that, the checks run offline.
- A Go module is built with TinyGo, a Rust crate with Cargo. `tools/pack` packs a module with a `manifest.toml` into
  `build/artifact.wasm`; the bootloader and the kernel, which have none, are transpiled to `build/index.js`.
- Each twin in `docs/examples/<name>/<language>/` has its own `manifest.toml` declaring the contract it serves. The
  build makes it with componentize-js and packs it with that manifest, so the platform and service tests run the same
  cases on both (F03).
- `pnpm check` validates `spec/`, generates everything again, rebuilds the components its platform tests load, and builds `dist/`
  to check its links.
- `pnpm evidence`, after `pnpm check`, runs the Rust, Go, service and platform tests, builds `dist/`, runs the browser suites and files each outcome under every rule ID
  its test name carries, in `build/conformance/`. It fills `report.json` from the spec's template and runs
  `spec/tools/gate.py` on it, which lists every rule still without passing evidence. A test name carries only the
  rules the test checks.
- `pnpm test` reads `dist/`, so run `pnpm build` first. It serves `dist/` as plain files on port 4391, apart from
  `pnpm start` on 4390. It needs Chromium (`pnpm exec playwright install chromium`). WebKit is not
  run: the system needs JSPI, which WebKit lacks, so its CV shows no Enter system button.
- `pnpm build` needs the CV page builder pinned in `scripts/site.toml`. The first build downloads it into
  `node_modules/.cache/site-build/` and checks its SHA-256.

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
- Test a service through its contract, in `test/services/`. The test loads the packed module on its own, answers the
  operations it imports and checks what its own operations return, so it holds for any language. The same cases also
  run on every build in `docs/examples/<name>/<language>/` whose manifest exports that contract.
- Keep a unit test inside a module only for behaviour its contract cannot show.
- Name a test after the behaviour it checks.
- When behaviour changes or is removed, change or delete its tests in the same commit.
- Before review, revert a fix, confirm its test fails, then restore the fix.
- Assert the parsed result and the state the user sees. Avoid assertions that pass either way, such as a non-zero
  exit alone or a substring that also appears in broken output.
- Record each check as evidence for the spec rule ID it verifies (V01–V04).

## See also

- [Core: release decision](spec/CORE.md)
- [Conventions](conventions.md)
