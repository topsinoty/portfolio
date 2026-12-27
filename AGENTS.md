# topsinoty.com

A framework-free CV that boots into a browser OS. Read docs/foundation.md for what it is and docs/architecture.md for where code goes.

- Toolchain: run Node, pnpm and Python through `mise exec node@26.15.1 pnpm@12.28.0 python@3.12 --`. Install with `pnpm install --frozen-lockfile`. Gate with `pnpm check`.
- The state is the system: the session is one saved state that the page only draws, and a reload must bring it back exactly (reload test in docs/foundation.md, Principles). The kernel, hosts and ports are how it is run. Known gaps are listed in docs/architecture.md under Today.
- Keep implementation language-agnostic: package logic/state lives behind the `Package` contract (language-portable; Rust is the current choice, not a requirement). TS is only a host adapter (browser/DOM/Worker/ports/fetch/process wiring) and must not own logic. Use the contract consistently.
- The owner of code is its folder. Words the docs use are defined in docs/ontology.ttl; add one there before the docs use it. Docs follow DITA topic types and RFC 2119 (docs/conventions.md, Docs).
- Put behaviour in its owner. The system calls its own commands and never keeps a second copy.
- Use native APIs and installed dependencies before writing any helper. Keep one implementation per behaviour.
- Aim for files of about 150 lines; lint refuses more than 300. Derive types instead of restating them. Details: docs/conventions.md.
- Lint refuses casts, `!`, regex, comments, suppressions, console, null and `.then` chains.
- When a change would duplicate code or need a workaround, restructure first, in its own commit.
- Checks and browser suites are in docs/testing.md. Keep the full output, and never report a pass from truncated output.
- Package changes follow docs/runbooks/lock-packages.md.
- Each fact has one home (docs/conventions.md, Docs). This file only points to them.
- `spec/` is the system's specification and the only home for its contracts, rules and words. Change behaviour by revising it first (spec/AGENTS.md).
- Out of scope: production credentials and live deployment. Leave the stashes on feat/browser-os-foundation intact.
