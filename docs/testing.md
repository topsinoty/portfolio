---
type: reference
---

# Testing

Which checks to run, and when a test earns its place. Script names are in `package.json`.

## Checks

| Run                                      | When                                         | Covers                                                                                                                               |
| ---------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm check`                             | Every change                                 | Rust format and Clippy, types, lint, unused code, CSS, format, package contracts, unit tests, docs vocabulary and the code diagram   |
| `pnpm docs`                              | Docs changed                                 | Topics, glossary, examples and the system diagram render in the local MkDocs site                                                    |
| `pnpm examples`                          | `docs/examples/` or `app@1` changed          | Builds every example in TypeScript, Python and Rust and checks that the three versions of each answer the same messages the same way |
| `pnpm test:system`                       | `os/`, boot, a Worker or the desktop changed | Builds the examples, then the browser OS in Chromium and WebKit: boot, commands, installing and running the examples, reset, reload  |
| `pnpm test:site`                         | Pages, templates or styles changed           | Public pages at 390, 768 and 1280 px with JavaScript on and off, the pre-entry network boundary, accessibility                       |
| `pnpm test:storage`                      | `os/boot/workspace` storage changed          | Persistence, read-only tabs, fallback                                                                                                |
| `pnpm build`, `lint:html`, `check:links` | Before a release                             | Generated HTML, routes, assets and fragments, offline                                                                                |
| `pnpm check:external`                    | Optional, online                             | External URLs                                                                                                                        |

- Run everything through `mise exec node@26.15.1 pnpm@12.28.0 python@3.12 --`.
- WebKit needs `WEBKIT_EXECUTABLE="$PWD/build/webkit/pw_run.sh"`; the suite needs both Chromium and WebKit.
- The browser system suite builds in memory and serves apart from `pnpm dev`.
- A fresh clone needs the network once: `pnpm install` runs `pnpm modules`, which builds the local modules and installs the locked packages kept in their own
  repositories (shell, tty, wm, site-build, release) into `node_modules/@packages`, then works offline. Run `pnpm modules` again after changing `modules/` or the locks.
- `pnpm examples` and `pnpm test:system` need `uv`; the first run downloads `componentize-py`.
- Every complete lint run also lints a deliberately invalid sample, proving the gate still rejects.
- Fix a finding rather than suppressing it.
- Keep the full output and real exit status of every check. Never report a pass from truncated output.

## Writing tests

A test is code maintained, so each one must earn its place. Before adding one, all four answers must be yes:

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
- A requirement's check is named next to it in `requirements.md`.
