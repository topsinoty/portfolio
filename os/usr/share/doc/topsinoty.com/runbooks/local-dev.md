# Run the site locally

**Purpose.** Build the release and serve its origins on this machine.

**When.** Before checking a change in a browser.

**Prerequisites.** mise with Node and pnpm at the versions pinned in `package.json`; `pnpm install --frozen-lockfile --ignore-scripts` has run.

**Steps.**

1. `mise exec node@26.15.1 pnpm@12.28.0 -- pnpm dev`. This builds into `dist/` and serves the local origins defined in
   `packages/site-worker/node/origins.ts`.
2. Open the site origin and choose Enter system on a window at least 760 px wide.

**Verify.** The CV loads, Enter system boots the desktop, and `verify` in a terminal reports that every file matches.

**Roll back.** Stop the server. `dist/` and `build/` are generated and safe to delete.
