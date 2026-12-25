---
type: reference
---

# Requirements

What the system must do. Keywords follow RFC 2119. Each requirement names the check that verifies it, or is marked
_unverified_ until one exists. Numbers group requirements by topic and are never reused. `architecture.md` describes how the target is built.

## 2. The CV comes first

- **R2.1** The CV MUST read completely with JavaScript off. — `test/site.ts`
- **R2.2** No system code MUST download before Enter system is clicked. — `test/site.ts`
- **R2.3** A release with an empty `boot.lock` MUST serve the CV with no system entry. — `test/sh.test.ts`

## 4. The running system

- **R4.1** The stateful version MUST execute only code it loaded from its release or installation. — _unverified_
- **R4.2** No program code MUST run on the tab's main thread; it runs only firmware. — _unverified_
- **R4.3** Every process MUST run in its own host Worker and reach beyond itself only through the ports the kernel
  granted. — _unverified_
- **R4.4** No process MUST hold the kernel or another process's objects; data MUST cross processes only by
  structured clone or transfer. — _unverified_
- **R4.6** A host that misses its liveness deadline MUST be terminated within 5 s, its processes MUST exit through
  the single cleanup path with the reason `hung`, and the tab MUST stay responsive. — _unverified_
- **R4.7** A kernel that stops answering MUST be stopped by firmware, which then offers Retry and recovery. — _unverified_
- **R4.8** A host over its `/etc/watchdog.toml` memory budget MUST be stopped. — _unverified_
- **R4.9** Boot MUST write each step and loaded artifact, with its size and time, to the journal, and MUST undo
  finished steps when one fails. — `test/system.ts` (artifacts _unverified_)
- **R4.11** All system logic MUST run in the client; hosting Workers MUST only serve files. — _unverified_
- **R4.12** Boot MUST run as bootloader, kernel init and display server, in that order: the bootloader MUST only
  load and start the kernel, and kernel init MUST start the drivers and the display server. — `test/system.ts`
  (order), `config/boundaries.ts` (bootloader scope)
- **R4.13** Only the display server MUST touch the page; display components MUST render only from the properties
  it gives them. — `config/eslint.ts` (page access and no reactive state)
- **R4.14** Every part MUST log to the kernel's journal, and during boot the display server MUST stream it on a
  black screen. — `test/system.ts`

## 7. Releases

- **R7.1** A release MUST be named by its version, and the same name MUST NOT be published twice. — _unverified_
- **R7.2** Every page MUST embed its release ID. — `topsinoty/topsi-site-build: test/build.test.ts`
- **R7.3** A release MUST NOT change after publication; `/_build.json` is the only file that changes. —
  `scripts/site-worker/test/site-worker.test.ts`
- **R7.4** `_os/index.json` MUST mark each file tracked or generated. — _unverified_

## 8. Determinism

- **R8.1** The site build MUST NOT read a clock, random numbers, network or locale. —
  `topsinoty/topsi-site-build: src/tests.rs`
- **R8.2** Files MUST be read in byte-sorted path order, and JSON MUST be written canonically (RFC 8785). —
  `modules/core/test/core.test.ts`

## 9. Origins and trust

- **R9.1** The site MUST be served from one origin by one Worker. — `test/system.ts`

## 10. Packages

- **R10.1** Locks MUST be exact, dependency-ordered and independent of catalog order. —
  `modules/pkgm/test/lock.test.ts`
- **R10.2** Locks MUST refuse duplicate IDs, missing or duplicate singleton providers, loops, shared commands and
  stale selections. — `modules/pkgm/test/lock.test.ts`
- **R10.3** pkgm MUST NOT run package code while locking. — `modules/pkgm/test/lock.test.ts`
- **R10.4** A package's exports MUST match its interface WIT, and it MUST import only interfaces it declares. —
  `pnpm check:packages`, `modules/pkgm/tests/component.rs`
- **R10.6** A stub MUST be versioned `0.0.1` and never fake output. — `pnpm check:packages`
- **R10.7** `pkgm install <url>` MUST be the only install path: it MUST read only the `release.json` at `<url>`
  (the package fields inline and the wasm URL) and MUST check the component against its contract. —
  `test/system.ts`, `modules/pkgm/src/source.rs`
- **R10.8** pkgm alone MUST write and read the install records; the loader MUST only read module files by path. —
  `config/boundaries.ts`

## 11. Content and the site build

- **R11.1** A profile MUST only rearrange; changing a shared fact MUST fail with `E_FACT`. —
  `topsinoty/topsi-site-build: test/schema.test.ts`
- **R11.2** Templates MUST read only `/srv/site/templates/`, treat undefined variables as errors and escape output by
  context. — `topsinoty/topsi-site-build: src/tests.rs`
- **R11.3** Markdown MUST refuse raw HTML and non-site, non-`https:`, non-`mailto:` links. —
  `topsinoty/topsi-site-build: src/tests.rs`
- **R11.5** A failed build MUST return no files. — `topsinoty/topsi-site-build: test/build.test.ts`
- **R11.6** Every page MUST have a title, description, canonical link and preview image; missing pages MUST return 404. — `test/site.ts`

## 12. Kernel

- **R12.1** Pid 1 MUST be the kernel, and every exit MUST clean up exactly once. — `modules/kernel/test/kernel.test.ts`
- **R12.2** A program MUST reach only the paths it was given. — `modules/kernel/test/kernel.test.ts`
- **R12.3** An `ask` interface MUST require a declaration, focus, a recent gesture, consent and an idle provider. —
  `modules/kernel/test/kernel.test.ts`
- **R12.4** A grant that arrives after exit MUST be closed at once. — `modules/kernel/test/kernel.test.ts`
- **R12.5** `/proc`, `/sys` and `/dev` MUST be read-only and made from kernel state. —
  `modules/kernel/test/kernel.test.ts`
- **R12.6** Every interface MUST have a definition in `os/share/interfaces/{name}@{major}.wit` and a registered
  provider before a program can open it; its access level in `os/etc/access.toml` MUST be open, declared, ask or
  system. — `modules/pkgm/tests/interfaces.rs` (providers _unverified_)

## 13. Filesystem

- **R13.1** A commit MUST be all or nothing, and a stale commit MUST be refused. — `modules/kernel/src/files` (_unverified_)
- **R13.2** A tab that dies mid-save MUST reopen at the last complete revision. — `test/workspace.test.ts`
- **R13.3** Storage MUST fall back from OPFS to IndexedDB to memory, and say so. — `test/storage.ts`
- **R13.4** Only one tab MUST write at a time; the second opens read-only and says why. — `test/storage.ts`
- **R13.5** The kernel MUST own the filesystem layout (`ROOT`, `CONFIG_DIR`, `STATE_DIR`, `APPS_DIR`, `USER_HOME`)
  and hand it to every process; no other code MUST write those paths out. — `modules/kernel/src/contract.rs`

## 14. Shell

- **R14.1** Arguments MUST NOT be parsed twice. — `topsinoty/topsi-shell: src/tests/language.rs`
- **R14.2** Pipes and redirects MUST produce one line naming the flag to use. — _unverified_
- **R14.3** Exit codes MUST follow 0, 1, 2, 126, 127 and 130. — `topsinoty/topsi-shell: src/tests/steps.rs`
- **R14.4** Every error MUST say what went wrong and what to type next. — _unverified_
- **R14.5** The prompt MUST stay under 5 KB compressed and render in under 5 ms. — `topsinoty/topsi-shell: src/prompt/tests.rs`
- **R14.6** The same shell MUST run on the checkout through `pnpm sh`. — `test/sh.test.ts`
- **R14.7** The shell MUST look up builtins, then `/bin`, `/bin`, `/bin` and `~/.local/bin`. —
  _unverified_

## 15. Terminal

- **R15.1** Unknown escape codes MUST be dropped, never printed. — `topsinoty/topsi-tty: src/tests.rs`
- **R15.2** Scrollback MUST keep 5,000 lines. — `topsinoty/topsi-tty: src/tests.rs`

## 16. Desktop

- **R16.1** Enter system MUST be the only way into the system, and MUST show only at 760 px or wider. —
  `test/site.ts`
- **R16.2** A failed boot step MUST stay visible with Retry, and finished steps MUST be undone. — `test/system.ts`
- **R16.3** Closing a window MUST stop its process, and ending the process MUST remove the window. —
  `topsinoty/topsi-wm: src/tests.rs`
- **R16.4** A bad setting MUST keep the last good settings and name the file and line; settings MUST NOT grant
  permissions. — `topsinoty/topsi-wm: src/tests.rs`
- **R16.5** The desktop MUST pass an automated accessibility check and work by keyboard alone. — `test/system.ts`
  (keyboard-only _unverified_)
- **R16.6** A reload of the tab MUST resume the saved OS session until Exit, including its windows, terminal history
  and working folders. A new tab or browser MUST open on the CV, and Enter system MUST resume the saved session.
  After 5 minutes without input the system MUST return to the CV. —
  `test/system.ts` (windows and terminal history; working folders _unverified_; idle return _unverified_)
- **R16.7** Exit system MUST stop every process, media track and host, leave full screen and
  restore the current public page. — `test/system.ts`

## 17. Local systems and apps

- **R17.2** `reset` MUST discard every saved change outside `STATE_DIR` and return to the release. —
  `modules/kernel/src/files/query.rs`, `test/system.ts`
- **R17.4** Recovery MUST work even if the visitor deleted the shell, package manager or kernel, and MUST never run
  local code. — _unverified_
- **R17.5** The system MUST NOT name any app. An app MUST install only from the terminal, after it shows what its
  package asks for, and MUST reach only the granted paths and declared interfaces, besides `open` ones; a window
  MUST need `display@1`. —
  `modules/pkgm/src/validator.rs`, `modules/kernel/src/process.rs` (install prompt _unverified_)

## 21. Hosting

- **R21.1** Every response MUST carry the security headers, including errors and redirects. —
  `scripts/site-worker/test/site-worker.test.ts`
- **R21.2** Release files MUST be cached forever, pages revalidated, and `/_build.json` never cached. —
  `scripts/site-worker/test/site-worker.test.ts`
- **R21.3** Deployment MUST publish the exact validated output and keep the old release live on failure. —
  _unverified_
- **R21.4** Validation MUST build twice from clean and compare, run `check`, and test in Chromium and
  WebKit on every push and pull request; pull requests MUST run without deployment credentials. — _unverified_
- **R21.5** `/r/{id}` MUST redirect to the same page and store nothing. — `scripts/site-worker/test/site-worker.test.ts`

## 22. Quality targets

Compressed sizes unless noted. Each target MUST be measured and recorded for every release; an unmeasured target is
unverified. — _unverified_ unless named

- **R22.1** HTML of `/` under 30 KB, and JavaScript before any interaction under 15 KB.
- **R22.2** Prompt under 5 KB.
- **R22.4** Largest Contentful Paint under 1.5 s on a phone over fast 4G, and Cumulative Layout Shift 0, including
  Enter system.
- **R22.5** Lighthouse SEO and accessibility 100 each.
- **R22.6** Idle desktop memory after Enter system is measured and recorded.

- **R22.7** Release scenarios MUST hold: removing the kernel and reloading still loads the CV and recovery; an edited
  copy never changes the public build; an open tab keeps its release while new visits get the new one; a failed
  deployment keeps the previous release. — _unverified_

## Deferred

Not part of the first version: merging a workspace into a newer release, signed build records, restore drills,
GitHub activity on the CV, past sites, games, a native shell core, and identity: signed-in visitors, tokens held in
memory by one service (`foundation.md`, Trust) and a Content Security Policy from the site Worker. Open: remaining CV content, what the surprise
link shows, other hostnames and archive storage costs.
