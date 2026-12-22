# Requirements

What the system must do. Keywords follow RFC 2119. Each requirement names the check that verifies it, or is marked
_unverified_ until one exists. Numbers group requirements by topic and are never reused. `architecture.md` describes how the target is built.

## 2. The CV comes first

- **R2.1** The CV MUST read completely with JavaScript off. — `test/site.ts`
- **R2.2** No system code MUST download before Enter system is clicked. — `test/site.ts`
- **R2.3** A release with an empty `packages.lock` MUST serve the CV with no system entry. — `test/sh.test.ts`

## 4. The running system

- **R4.1** The stateful version MUST execute only code it loaded from its release or the visitor's installation and
  verified by hash. — _unverified_
- **R4.2** No program code MUST run on the tab's main thread; it runs only firmware. — _unverified_
- **R4.3** Every process MUST run in its own compartment inside a host Worker, or in a runner frame, and see only the
  globals and ports the kernel granted. — _unverified_
- **R4.4** No process MUST hold the kernel or another process's objects; data MUST cross processes only by
  structured clone or transfer. — _unverified_
- **R4.5** A program MUST run unchanged in every placement: shared host, own host or runner frame. — _unverified_
- **R4.6** A host that misses its liveness deadline MUST be terminated within 5 s, its processes MUST exit through
  the single cleanup path with the reason `hung`, and the tab MUST stay responsive. — _unverified_
- **R4.7** A terminated server MUST restart from its verified artifact; a kernel that stops answering MUST be stopped
  by firmware, which then offers Retry, recovery and export. — _unverified_
- **R4.8** A host over its `/etc/os.toml` memory budget MUST be stopped. — _unverified_
- **R4.9** Boot MUST report each step and loaded artifact with its size and time, and MUST undo finished steps when
  one fails. — `test/system.ts` (artifacts _unverified_)
- **R4.10** CI MUST build the site by booting the same kernel on Node providers and running `check` and `build` as
  programs. — _unverified_
- **R4.11** All system logic MUST run in the client; hosting Workers MUST only serve bytes and guard trust
  boundaries. — _unverified_

## 7. Releases

- **R7.1** A release ID MUST be the SHA-256 of the commit, commit time, tracked files, locks, Node version and build
  options, including working-tree bytes. — _unverified_
- **R7.2** Every page MUST embed its release ID. — `packages/site-build/test/build.test.ts`
- **R7.3** A release MUST NOT change after publication; `/_build.json` is the only file that changes. —
  `packages/site-worker/test/site-worker.test.ts`
- **R7.4** `_os/index.json` MUST mark each file tracked, generated or installed, with the Git blob ID for tracked
  files. — _unverified_
- **R7.5** `verify` MUST report missing, extra and changed files separately. —
  `packages/release/test/release.test.ts`, `test/system.ts`
- **R7.6** `verify --build` and `verify --dist` MUST run in the Node host. — _unverified_

## 8. Determinism

- **R8.1** The site build MUST NOT read a clock, random numbers, network or locale. —
  `packages/site-build/src/tests.rs`
- **R8.2** Files MUST be read in byte-sorted path order, and JSON MUST be written canonically (RFC 8785). —
  `packages/core/test/core.test.ts`
- **R8.3** Node and browser builds MUST produce identical bytes. — `test/parity.ts`

## 9. Origins and trust

- **R9.1** The site, preview, runner and auth MUST be separate origins with their own Workers. — `test/system.ts`
  (auth _unverified_)
- **R9.2** Every cross-origin message MUST be schema-checked for version, sender and instance. —
  _unverified_
- **R9.3** The runner MUST be on a separate site from topsinoty.com, so its frames get their own renderer process. —
  _unverified_

## 10. Packages

- **R10.1** Locks MUST be exact, dependency-ordered and independent of catalog order. —
  `packages/pkgm/test/lock.test.ts`
- **R10.2** Locks MUST refuse duplicate IDs, missing or duplicate singleton providers, loops, shared commands or
  routes, and stale selections. — `packages/pkgm/test/lock.test.ts`
- **R10.3** pkgm MUST NOT run package code while installing and MUST refuse bytes that fail their size or hash. —
  `packages/pkgm/test/lock.test.ts`, `packages/core/test/core.test.ts`
- **R10.4** A package's exports MUST match its interface definition. — `pnpm check:packages`
- **R10.5** `pkgm install|update|remove|replace|list` MUST work in the browser as specified. — _unverified_
- **R10.6** A stub MUST be versioned `0.0.1`, say `stub = true` and never fake output. — `pnpm check:packages`

## 11. Content and the site build

- **R11.1** A profile MUST only rearrange; changing a shared fact MUST fail with `E_FACT`. —
  `packages/site-build/test/schema.test.ts`
- **R11.2** Templates MUST read only `/srv/site/templates/`, treat undefined variables as errors and escape output by
  context. — `packages/site-build/src/tests.rs`
- **R11.3** Markdown MUST refuse raw HTML and non-site, non-`https:`, non-`mailto:` links. —
  `packages/site-build/src/tests.rs`
- **R11.4** The build MUST enforce its input, output, include, operation and diagnostic limits. —
  `packages/site-build/src/tests.rs`
- **R11.5** A failed build MUST return no files. — `packages/site-build/test/build.test.ts`
- **R11.6** Every page MUST have a title, description, canonical link and preview image; missing pages MUST return 404. — `test/site.ts`

## 12. Kernel

- **R12.1** Pid 1 MUST be the kernel, and every exit MUST clean up exactly once. — `packages/kernel/test/kernel.test.ts`
- **R12.2** A program MUST reach only the paths it was given. — `packages/kernel/test/kernel.test.ts`
- **R12.3** An `ask` interface MUST require a declaration, focus, a recent gesture, consent and an idle provider. —
  `packages/kernel/test/kernel.test.ts`
- **R12.4** A grant that arrives after exit MUST be closed at once. — `packages/kernel/test/kernel.test.ts`
- **R12.5** `/proc`, `/sys` and `/dev` MUST be read-only and made from kernel state. —
  `packages/kernel/test/kernel.test.ts`
- **R12.6** Every interface MUST have a definition in `os/usr/share/interfaces/{name}@{major}.toml` and a registered
  provider before a program can open it; its access level MUST be open, declared, ask or system. —
  `packages/pkgm/test/interfaces.test.ts` (providers _unverified_)

## 13. Filesystem

- **R13.1** A commit MUST be all or nothing, and a stale commit MUST be refused. — `packages/fs/test/fs.test.ts`
- **R13.2** A tab that dies mid-save MUST reopen at the last complete revision. — `test/workspace.test.ts`
- **R13.3** Storage MUST fall back from OPFS to IndexedDB to memory, and say so. — `test/storage.ts`
- **R13.4** Only one tab MUST write at a time; the second opens read-only and says why. — `test/storage.ts`

## 14. Shell

- **R14.1** Arguments MUST NOT be parsed twice. — `packages/shell/src/tests/language.rs`
- **R14.2** Pipes and redirects MUST produce one line naming the flag to use. — _unverified_
- **R14.3** Exit codes MUST follow 0, 1, 2, 126, 127 and 130. — `packages/shell/src/tests/steps.rs`
- **R14.4** Every error MUST say what went wrong and what to type next. — _unverified_
- **R14.5** The prompt MUST stay under 5 KB compressed and render in under 5 ms. — `packages/shell/src/prompt/tests.rs`
- **R14.6** The same shell MUST run on the checkout through `pnpm sh`. — `test/sh.test.ts`
- **R14.7** The shell MUST look up builtins, then `/usr/local/bin`, `/usr/bin`, `/bin` and `~/.local/bin`, and an
  installed app MUST NOT shadow a system command. — _unverified_

## 15. Terminal

- **R15.1** Unknown escape codes MUST be dropped, never printed. — `packages/tty/src/tests.rs`
- **R15.2** Scrollback MUST keep 5,000 lines. — `packages/tty/src/tests.rs`

## 16. Desktop

- **R16.1** Enter system MUST be the only way into the system, and MUST show only at 760 px or wider. —
  `test/site.ts`
- **R16.2** A failed boot step MUST stay visible with Retry, and finished steps MUST be undone. — `test/system.ts`
- **R16.3** Closing a window MUST stop its process, and ending the process MUST remove the window. —
  `packages/wm/src/tests.rs`
- **R16.4** A bad setting MUST keep the last good settings and name the file and line; settings MUST NOT grant
  permissions. — `packages/desktop/src/tests.rs`
- **R16.5** The desktop MUST pass an automated accessibility check and work by keyboard alone. — `test/system.ts`
  (keyboard-only _unverified_)
- **R16.6** A reload of the tab MUST resume the saved OS session until Exit, including its windows, terminal history
  and working folders. A new tab or browser MUST open on the CV, and Enter system MUST resume the saved session.
  After 5 minutes without input the system MUST return to the CV, unless an editor holds unsaved changes. —
  `test/system.ts` (windows and terminal history; working folders _unverified_; idle return _unverified_)
- **R16.7** Exit system MUST offer unsaved work, stop every process, media track and host, leave full screen and
  restore the current public page. — `test/system.ts`

## 17. Editor and local systems

- **R17.1** The editor MUST save through fs and show saved, pending, memory-only or failed. —
  `packages/web-editor/src/tests.rs`
- **R17.2** Builds MUST run in a worker, and an older result MUST be discarded. — _unverified_
- **R17.3** `reboot` MUST rebuild the modified installation and boot it in a runner frame, with Return to published
  system outside it. — _unverified_
- **R17.4** Recovery MUST work even if the visitor deleted the shell, package manager or kernel, and MUST never run
  local code. — _unverified_

## 18. Preview and export

- **R18.1** Preview pages MUST run no scripts and MUST NOT leave the preview path. —
  `packages/preview/test/store.test.ts`, `test/system.ts`
- **R18.2** Only the newest generation MUST be served, and idle sessions MUST expire after 30 minutes. —
  `packages/preview/test/store.test.ts`
- **R18.3** `export --patch` MUST apply with Git; `export --zip` MUST list the base, written files and deletions. —
  `test/export.test.ts`
- **R18.4** Export MUST exclude home, runtime files, packages and secrets. — `packages/release/test/changes.test.ts`

## 19. Apps

- **R19.1** App messages MUST be versioned, and unknown, malformed or oversized ones MUST be refused. —
  _unverified_
- **R19.2** The runner MUST check the app's hash and refuse unsupported or oversized apps. —
  _unverified_
- **R19.3** An app MUST run in a runner frame and have no network access, top-level navigation or storage outside
  its handles. — _unverified_
- **R19.4** `/r/{id}` MUST redirect to the same page and store nothing. — `packages/site-worker/test/site-worker.test.ts`

## 20. Contributions

- **R20.1** The auth service MUST rebuild and validate the diff itself and refuse any change it did not show for
  approval. — _unverified_
- **R20.2** Sign-in MUST use random `state` and PKCE S256. — _unverified_
- **R20.3** Only distro source under `os/` MUST be accepted; path escapes, links, personal mounts, generated
  output, installed packages and detected secrets MUST be refused. — `packages/release/test/changes.test.ts`
  (server side _unverified_)
- **R20.4** The token MUST stay server-side for at most ten minutes and be revoked on completion, cancellation or
  expiry; retries MUST resume by request ID without a second pull request. — _unverified_

## 21. Hosting

- **R21.1** Every response MUST carry the security headers, including errors and redirects. —
  `packages/site-worker/test/site-worker.test.ts`
- **R21.2** Release files MUST be cached forever, pages revalidated, and `/_build.json` never cached. —
  `packages/site-worker/test/site-worker.test.ts`
- **R21.3** Deployment MUST publish the exact validated output and keep the old release live on failure. —
  _unverified_
- **R21.4** Validation MUST build twice from clean and compare, run `check` and `verify`, and test in Chromium and
  WebKit on every push and pull request; pull requests MUST run without deployment credentials. — _unverified_

## 22. Quality targets

Compressed sizes unless noted. Each target MUST be measured and recorded for every release; an unmeasured target is
unverified. — _unverified_ unless named

- **R22.1** HTML of `/` under 30 KB, and JavaScript before any interaction under 15 KB.
- **R22.2** Each app on first open under 60 KB; prompt and picker under 5 KB each.
- **R22.3** Workspace 2 to the first edit under 300 KB.
- **R22.4** Largest Contentful Paint under 1.5 s on a phone over fast 4G, and Cumulative Layout Shift 0, including
  Enter system.
- **R22.5** Lighthouse SEO and accessibility 100 each.
- **R22.6** Idle desktop memory after Enter system is measured and recorded.

- **R22.7** Release scenarios MUST hold: removing the kernel and rebooting still loads the CV and recovery; a modified
  builder never changes the public build; a replacement system gets only selected files; a closed app's late camera
  grant is closed; a preview's scripts and external links go nowhere; the auth service refuses invalid or altered
  diffs; an open tab keeps its release while new visits get the new one; a failed deployment keeps the previous
  release. — preview: `test/system.ts`; late grant: `packages/kernel/test/kernel.test.ts`; others _unverified_

## Deferred

Not part of the first version: merging a workspace into a newer release, signed build records, restore drills,
GitHub activity on the CV, pull requests to package repos, past sites, games, BPM by listening and a native shell
core. Open: remaining CV content, what the surprise link shows, the runner's site and other hostnames, archive storage
costs, the browser compiler for local builds.
