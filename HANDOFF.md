# Handoff: packages become pure Rust logic

Branch `feat/browser-os`. History is provisional; do not offer to reorder commits.

## Goal

Every package is Rust logic behind one contract, `topsi_core::Package` (`new`, `step(message) -> effects`, `save`,
`restore`), exported with `topsi_core::export!`. All browser and kernel glue lives in `os/` TypeScript. Borders stay
language-agnostic so the logic can later be ported to Python; build nothing Python-specific. No compatibility shims:
when something moves, the old copy is deleted.

## Done

- fs, desktop, web-editor, tty, shell and picker are Rust packages (picker dialog: `os/boot/desktop/pick.ts`; Rust
  reports UTF-16 highlight positions). Prompt is a module inside the shell crate
  (`packages/shell/src/native/prompt/`); the prompt package was removed.
- `topsi-core` carries the shared system contract:
  - `system.rs`: `Call` and `Reply` (fs calls plus `Workspace`, `Clock`, `Spawn`, `Wait`, `Kill`, `Chdir`, `Logout`).
  - `journal.rs`: `Journal` caches replies keyed by `Call`. A pure step fetches through it; a missing reply returns
    `Stop::Missing`, the package emits `journal.requests()` as `Effect::Call`, and reruns when `settle` reports every
    non-detached request answered. `gather` batches fetches. `forget` clears between phases.
  - `paths.rs`: `normalize`, `parent`, `within`, `expand_home`, `absolute`, `resolve` (moved out of fs).
  - `terminal.rs`: escape and key constants.
- os answers calls in `os/usr/lib/system/call.ts` (`perform`, fs) and `process.ts` (`system`, process calls).
- Shell glue: `os/usr/lib/runtime/sh.ts` (`shellProgram`, `shellDefinition`, `shellRegistration`, `ShellHandle`).
  Command glue: `os/usr/lib/command/program.ts`, imported through `~/usr/lib/command` only (the Node host bundles
  against that index).
- Gates at the last commit: `pnpm check` passes; test:system passes in Chromium. WebKit fails on the known
  `reset`→`eset` keystroke flake (mention in one line, never debug).

## Next, in order

1. Leftover logic in os glue (task 7): tty transcript store in `os/usr/lib/runtime/tty.ts`, desktop shortcut map and
   search entry assembly (`os/boot/desktop/keys.ts`, `search.ts`), `storageText` in `bar.ts`.
   - The transcript store (append, 200 000-char cap, keep 20 most recent terminals, replay up to the last newline) is
     about 30 lines; `export!` allows one Package per crate, so it needs its own crate or a home in an existing one.
     Decide before writing.
   - Desktop and editor keep private pending maps. `Journal` serves one job at a time, and both packages overlap
     requests (open during save; settings load during a walk). Moving them needs `Journal` scoped per job first.
2. Kernel to Rust and delete the fs TypeScript layer. Kernel TS is ~2000 lines (client, channel, handle, io, host,
   supervision, process, events, programs, composition, mounts, virtual, resources, kernel) over the Rust `Machine`
   (~800 lines). The fs TS layer (`driver.ts`, `fs.ts` overlay, `port.ts` `remoteFiles`/`fileMethods`) is imported by
   kernel TS, so both move together. Open design question: programs link `@packages/kernel` (`serveProgram`, `invoke`)
   as one shared module; if that glue moves to os/, it needs a linked os library like `~/usr/lib/command` (see
   `os/boot/node/executables.ts`, `library()`), or every program bundle carries a copy. Ask the user. Plan items: `Machine` becomes a Package (time as a message field); liveFiles,
   childMounts and mountList via topsi-fs; merge `packages/fs/src/driver.ts` into `os/usr/lib/runtime/fs.ts`; move
   `packages/fs/node` to `os/boot/node`; `packages/fs/src` keeps only `index.ts`; add a REVISION_CONFLICT Rust test and
   repoint R13.1; split `kernel.test.ts`; update `os@1.toml`; re-pin everything; run all suites.
3. Other packages still holding TS logic (lines of TS): core 655 (bytes, paths, listeners, link, logger: decide what is
   glue for os/ and what is Rust), pkgm 449, preview 746, release 249 + 98, site-build 274. Release needs a SHA-256, a
   unified diff and a zip writer; no such crates are in `Cargo.lock` (crates.io is reachable) — ask before adding.
4. Then an enforcement check in `scripts/check.py` (no `packages/*/src/**/*.ts` beyond `index.ts`) and docs
   (conventions, architecture, testing).

## Rules learned the hard way

- Run tools through `mise exec node@26.15.1 pnpm@12.28.0 python@3.12 --`. Rebuild WASM with `python3 scripts/wasm.py`.
- Package change: bump `package.toml` and `os/etc/distro.toml`, `git add` new files explicitly, commit, `pnpm lock`,
  commit the locks. An empty bundle is refused by the lock.
- Set `WEBKIT_EXECUTABLE="$PWD/build/webkit/pw_run.sh"` in the same command as `pnpm test:system`.
- Mark Rust types holding maps with `#[tsify(hashmap_as_object)]`, or they cross as JS `Map`.
- Do not enable `preserve_order` on `serde_json` or `toml`: feature unification changes the site-build output.
- Rust type names must not collide with core names (wasm.py imports undeclared core types into each package).
- Rust files max 300 lines, `scripts/*.py` max 100; clippy runs with `-D warnings`.
- TS lint bans casts, `!`, regex, comments, `null`, `.then`, else-if without else, high complexity; os imports use
  `~/...` aliases. Do not run prettier on `docs` (symlink) or on `os/etc/packages.lock`.
