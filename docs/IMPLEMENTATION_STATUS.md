# Browser OS implementation status

Work is on `feat/browser-os` in the current checkout. The starting point on `main` is `c7a7758`. Nothing has been deployed. The public content is fixture data. The approved scope covers sections 1–22 of `topsinoty-system-revised.md`.

## Where to resume

Enter system now boots the pinned release onto the page. `npm run build` writes `/releases/{id}/`, which holds the pages, `boot.js`, `build-worker.js`, `_os/index.json`, the tracked tree and `manifest.json`. It also writes `/_build.json`. The release ID is the SHA-256 of the commit, the tracked blobs, the locks, the Node version and the build options; see `scripts/tooling/release.ts`. `os/boot/boot.ts` runs these steps:

1. Check the manifest and its index.
2. Mount the verified overlay.
3. Start the kernel with `/var/log/boot.log`.
4. Register the commands.
5. Attach the desktop.

If any step fails, boot undoes the earlier steps in reverse order and the page offers Retry. `npm run test:system` covers this in Chromium and WebKit. It enters the system, opens a terminal with Alt+Enter, runs commands, edits and saves a file, closes a window and exits. It also refuses a tampered index and a tampered file.

Next, in order:

1. The four-origin local harness with mocked GitHub. Preview, runner and auth are separate origins.
2. Export, diff and reset, with the diff as a shared Zod schema.
3. Reboot and recovery.
4. Preview service worker.
5. pkgm install, then runner and apps.
6. Release verify and rollback. Before verify, the release ID must cover working-tree bytes or refuse dirty builds.
7. Workers, OAuth and PRs.
8. Workflows and audits.

Not done yet: the manifest is matched by `releaseId` but not pinned to the sha256 in `/_build.json`.

## Working pieces

| Area         | Implementation and evidence                                                                                                                                                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Quality gate | `docs/QUALITY_GATE.md`, `eslint.config.ts`, `scripts/lint.ts` and `scripts/boundaries.ts` cover native TypeScript, Total TypeScript Reset, style, comments and module boundaries. Scripts and the kernel use the logger in `packages/foundation`.                                      |
| Packages     | `packages/pkgm` resolves declared dependencies and installs hash-checked files. `scripts/tooling` compiles public exports and generates exact pins. `os/usr/share/interfaces` holds versioned contracts. A protected-tag workflow builds package artifacts.                            |
| CV           | `packages/site-build` renders `os/srv/site` from a snapshot. Liquid, Markdown, TOML, schemas and canonical JSON have deterministic tests. The framework-free CV includes project pages, profiles, print styles and a click-only entry. See `docs/DESIGN.md`.                           |
| Files        | `packages/fs` implements lazy verified reads, atomic revisions, snapshots, private storage, fallback and tab locking.                                                                                                                                                                  |
| Kernel       | `packages/kernel` manages programs, mounts, live state, handles and cleanup. Tests cover permission denial, interruption, process exit and device release.                                                                                                                             |
| Desktop      | `packages/tty`, `packages/wm`, `packages/picker`, `packages/web-editor` and `packages/desktop` provide the terminal screen, windows on two workspaces, fuzzy search, the editor and the bar. Settings come from `/etc` and `~/.config` TOML; a bad value keeps the last good settings. |
| Shell        | `packages/shell` handles quotes, variables, globs, operators, lookup, completion, history and cancellation. `packages/prompt` renders facts with configurable TOML modules.                                                                                                            |

## Checks run so far

Use Node 26.15.1 and npm 12.2.3. Install with `npm ci --ignore-scripts`. Run `npm run check` for the main gate. Run `npm run build` before checking generated pages. The branch has passed type, style, package, schema and unit checks at their respective milestones. Each new milestone needs its own fresh checks.

- `npm run test:parity` compared Node and browser worker output in Chromium and WebKit.
- `npm run test:site` exercised the public pages at 390, 768 and 1280 pixels with JavaScript on and off. It checked the pre-entry network boundary and accessibility of representative pages.
- `npm run test:system` boots the desktop and checks tamper refusal in both engines.
- `npm run test:storage` exercised persistence, read-only tabs and fallback in both engines.
- `npm run lint:html` and `npm run check:links` checked the generated site. Local screenshots and other evidence are under ignored `build/reports`.
- `npm run lock` requires committed package sources. Review the generated catalog and locks and run `npm run check:locks` before committing them. Knip is installed separately and still needs final integration.

## Remaining release work

1. Connect frozen-revision builds, isolated private previews, export, settings, package changes and recoverable local reboot.
2. Implement app isolation, versioned messaging, device grants and QR, BPM, microphone and camera apps. Keep failed isolation formats disabled.
3. Build immutable releases and verify them, including rollback. Implement and test the site, preview, runner and auth Workers on four local origins with mocked GitHub responses.
4. Finish validation, refresh and deployment workflows, documentation, interaction and security tests, performance measurements and final audits. The current static build is an intermediate output.

The original prototype remains on `feat/browser-os-foundation` with its named stash `Preserve remaining browser OS prototype on feat/browser-os-foundation before clean rebuild`. A separate stash preserves framework-generated changes. Leave both intact. Production credentials and live deployment remain outside this task.
