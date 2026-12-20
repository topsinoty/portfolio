# Browser OS implementation status

Work is on `feat/browser-os` in the current checkout. The starting point on `main` is `c7a7758`. Nothing has been deployed. The public content is fixture data. The approved scope covers sections 1–22 of `topsinoty-system-revised.md`.

## Where to resume

The latest tested implementation is `5ff4946`. The shell runs under the kernel. It accepts a line and executes registered commands, but only the test harness registers example commands. Next, implement the distribution commands in `os/bin`, `os/usr/bin` and `os/usr/local/bin`. Connect the shared command registry to a Node host for `npm run sh` and the browser host. Then connect interactive line editing to tty. The shell descriptor still marks this unfinished package as a stub. Its locks need regenerating after the source milestone is committed.

## Working pieces

| Area         | Implementation and evidence                                                                                                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Quality gate | `docs/QUALITY_GATE.md`, `eslint.config.ts`, `scripts/lint.ts` and `scripts/boundaries.ts` cover native TypeScript, Total TypeScript Reset, style, comments and module boundaries. Scripts and the kernel use the logger in `packages/foundation`.            |
| Packages     | `packages/pkgm` resolves declared dependencies and installs hash-checked files. `scripts/tooling` compiles public exports and generates exact pins. `os/usr/share/interfaces` holds versioned contracts. A protected-tag workflow builds package artifacts.  |
| CV           | `packages/site-build` renders `os/srv/site` from a snapshot. Liquid, Markdown, TOML, schemas and canonical JSON have deterministic tests. The framework-free CV includes project pages, profiles, print styles and a click-only entry. See `docs/DESIGN.md`. |
| Files        | `packages/fs` implements lazy verified reads, atomic revisions, snapshots, private storage, fallback and tab locking.                                                                                                                                        |
| Kernel       | `packages/kernel` manages programs, mounts, live state, handles and cleanup. Tests cover permission denial, interruption, process exit and device release.                                                                                                   |
| Shell        | `packages/shell` handles quotes, variables, globs, operators, lookup, completion, history and cancellation. `packages/prompt` renders facts with configurable TOML modules.                                                                                  |

## Checks run so far

Use Node 26.15.1 and npm 12.2.3. Install with `npm ci --ignore-scripts`. Run `npm run check` for the main gate. Run `npm run build` before checking generated pages. The branch has passed type, style, package, schema and unit checks at their respective milestones. Each new milestone needs its own fresh checks.

- `npm run test:parity` compared Node and browser worker output in Chromium and WebKit.
- `npm run test:site` exercised the public pages at 390, 768 and 1280 pixels with JavaScript on and off. It checked the pre-entry network boundary and accessibility of representative pages.
- `npm run test:storage` exercised persistence, read-only tabs and fallback in both engines.
- `npm run lint:html` and `npm run check:links` checked the generated site. Local screenshots and other evidence are under ignored `build/reports`.
- `npm run lock` requires committed package sources. Review the generated catalog and locks and run `npm run check:locks` before committing them. Knip is installed separately and still needs final integration.

## Remaining release work

1. Finish commands, interactive terminal, picker, window manager, browser boot and editor. The public entry currently has no completed desktop to start.
2. Connect frozen-revision builds, isolated private previews, export, settings, package changes and recoverable local reboot.
3. Implement app isolation, versioned messaging, device grants and QR, BPM, microphone and camera apps. Keep failed isolation formats disabled.
4. Build immutable releases and verify them, including rollback. Implement and test the site, preview, runner and auth Workers on four local origins with mocked GitHub responses.
5. Finish validation, refresh and deployment workflows, documentation, interaction and security tests, performance measurements and final audits. The current static build is an intermediate output.

The original prototype remains on `feat/browser-os-foundation` with its named stash `Preserve remaining browser OS prototype on feat/browser-os-foundation before clean rebuild`. A separate stash preserves framework-generated changes. Leave both intact. Production credentials and live deployment remain outside this task.
