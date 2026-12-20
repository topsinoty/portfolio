# Testing

Which checks to run, and when a test earns its place. Script names are in `package.json`.

## Checks

| Run                                         | When                                         | Covers                                                                                                         |
| ------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `npm run check`                             | Every change                                 | Types, lint, CSS, format, package contracts, schemas, unit tests                                               |
| `npm run test:system`                       | `os/`, boot, a Worker or the desktop changed | The browser OS in Chromium and WebKit: boot, commands, editing, preview, changes, tampering                    |
| `npm run test:site`                         | Pages, templates or styles changed           | Public pages at 390, 768 and 1280 px with JavaScript on and off, the pre-entry network boundary, accessibility |
| `npm run test:storage`                      | `packages/fs` storage changed                | Persistence, read-only tabs, fallback                                                                          |
| `npm run test:parity`                       | The site build changed                       | Node and browser build output are identical                                                                    |
| `npm run build`, `lint:html`, `check:links` | Before a release                             | Generated HTML, routes, assets and fragments, offline                                                          |
| `npm run lint:unused`                       | Before a release                             | Unused files, exports and dependencies (Knip)                                                                  |
| `npm run check:external`                    | Optional, online                             | External URLs                                                                                                  |

- Run everything through `mise exec node@26.15.1 --`.
- WebKit needs `WEBKIT_EXECUTABLE="$PWD/build/webkit/pw_run.sh"`; without it only Chromium runs.
- The browser suites build into `build/system-dist` and serve on the test origins in `scripts/tooling/origins.ts`,
  apart from `npm run dev`.
- Every complete lint run also lints a deliberately invalid sample, proving the gate still rejects.
- Fix a finding rather than suppressing it.
- Keep the full output and real exit status of every check. Never report a pass from truncated output.

## Writing tests

A test is code maintained, so each one must earn its place. Before adding one, all four answers must be yes:

1. Does a user, caller or operator see something break when it fails?
2. Does it fail without the change it covers?
3. Is it new? If a test already covers the behaviour, add a case there.
4. Does it test our code rather than the platform or a library?

- Don't test wiring, one-line pass-throughs, a library's own behaviour, markup or layout, or how something used to
  work.
- Name a test after the behaviour it checks.
- When behaviour changes or is removed, change or delete its tests in the same commit.
- Before review, revert a fix, confirm its test fails, then restore the fix.
- Assert the parsed result and the state the user sees. Avoid assertions that pass either way, such as a non-zero
  exit alone or a substring that also appears in broken output.
- A requirement's check is named next to it in `requirements.md`.
