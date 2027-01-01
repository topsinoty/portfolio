---
type: reference
---

# Testing

Which checks to run, and when a test earns its place. The scripts are defined in `package.json`.

## Checks

Run every check through `mise exec node@26.15.1 pnpm@12.28.0 python@3.12 --`.

| Run          | When                                          | Covers                                                                                                                                                                                        |
| ------------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check` | Every change                                  | Rust format and Clippy, Go format, vet and lint, types, lint, unused code, CSS, format, the Smithy contracts and their pins, unit, service and platform tests, docs vocabulary, offline links |
| `pnpm docs`  | Docs changed                                  | Topics, glossary and the system diagram render in the local MkDocs site                                                                                                                       |
| `pnpm test`  | `os/`, pages, a Worker or the desktop changed | The browser suites in Chromium against `dist/` on a static file server: the CV without scripting and before entry, entering, using and reloading the desktop, Workers                         |

### Setup

- A fresh clone needs the network once. Run `mise install`, then `pnpm install`. Its `postinstall` generates everything Git does not hold: it fetches the pinned modules, generates the bindings of the bootloader and builds it and `tools/`. The first `pnpm check` also downloads the Python packages of the docs and the CV page builder.
  After that, the checks run offline.
- `pnpm install` generates nothing when the dependencies are already current. After pulling changes, run
  `pnpm generate`.
- Each fetched module is already packed by its own release. The example twins and the platform tests' programs are
  packed with `oscli`, and the bootloader and the kernel are transpiled to an `index.js`.
- The build, the platform tests and the browser tests run `oscli` from `PATH`; the browser tests run `OSCLI` instead
  when it is set. Install it from `topsinoty/oscli`, by its `install.sh`. An example names its remotes by URL; until
  those are served, give oscli local addresses under the same names (`oscli remote add -g kernel ../topsi-kernel/site`).
  The test programs and each browser test's apps get a config file of their own, pointed at the `os/share` or `dist/`
  being tested.
- The unit tests of a module run in its own repository. Its release holds their outcome, and `pnpm evidence` files it
  under the rules with the rest.
- Each twin in `docs/examples/<name>/<language>/` has its own `manifest.toml` declaring the contract it serves. The
  build makes it with componentize-qjs and packs it with that manifest, so the platform and service tests run the same
  cases on both (F03).
- `pnpm check` validates the contracts, generates everything again, and builds `dist/`
  to check its links.
- The platform and service tests run two files at a time, because they check time limits and each file starts several
  Workers.
- `pnpm evidence`, after `pnpm check`, builds `dist/`, runs the Rust, Go, service, platform and browser tests and files each outcome under every rule ID
  its test name carries, in `build/conformance/report.json`. It fails on a failed or skipped test and on any rule
  without passing evidence. A test name carries only the rules the test checks.
- `pnpm test` reads `dist/`, so run `pnpm build` first. It serves `dist/` as plain files on any free port, apart from
  `pnpm start` on 4390. It needs Chromium (`pnpm exec playwright install chromium`). WebKit is not
  run: the system needs JSPI, which WebKit lacks, so its CV shows no Enter system button.
- `pnpm build` needs the CV page builder pinned in `scripts/build/site.toml`. The first build downloads it into
  `node_modules/.cache/site-build/` and checks its SHA-256.

### Reporting results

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
- Test a service through its contract, in `tests/services/`. The test loads the packed module on its own, answers the
  operations it imports and checks what its own operations return, so it holds for any language. The same cases also
  run on every build in `docs/examples/<name>/<language>/` whose manifest exports that contract.
- Write a unit test in a module's `test/` only for behaviour its contract cannot show.
- Name a test after the behaviour it checks.
- When behaviour changes or is removed, change or delete its tests in the same commit.
- Before review, revert a fix, confirm its test fails, then restore the fix.
- Assert the parsed result and the state the user sees. Avoid assertions that pass either way, such as a non-zero
  exit alone or a substring that also appears in broken output.
- Record each check as evidence for the rule ID it verifies (V01–V04).

## See also

- [Conformance rules](rules/conformance.md)
- [Conventions](conventions.md)
