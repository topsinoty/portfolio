# topsinoty.com

A framework-free CV that boots into a browser OS. Read docs/foundation.md for what it is and docs/architecture.md for where code goes.

- Toolchain: run Node, pnpm and Python through `mise exec node@26.15.1 pnpm@12.28.0 python@3.12 --`. Install with `pnpm install --frozen-lockfile`. Gate with `pnpm check`.
- The state is the system: the session is one saved state that the page only draws, and a reload must bring it back exactly (reload test in docs/foundation.md, Principles). The kernel, hosts and ports are how it is run. Known gaps are listed in docs/architecture.md under Today.
- The OS is modules that meet only through contracts; nothing may depend on a module's language. Every module, the bootloader too, is a repository of its own, `topsinoty/topsi-<id>`, that owns its Smithy files. The system, `topsinoty/topsi-os`, pins their releases, and `os/etc/system.toml` pins the system's. TS in `os/boot` is only a host adapter (browser/DOM/Worker/storage wiring) and must not own logic.
- The owner of code is its folder. Words the docs use are defined in docs/ontology.ttl; add one there before the docs use it. Docs follow DITA topic types and RFC 2119 (docs/conventions.md, Docs).
- Put behaviour in its owner and never keep a second copy.
- A boundary must mean something, state has one owner, and an operation reads in order (docs/conventions.md, Shape of a module). Never answer a design complaint by only moving files.
- Use native APIs and installed dependencies before writing any helper. Keep one implementation per behaviour.
- Aim for files of about 150 lines; lint refuses more than 300. Derive types instead of restating them. Details: docs/conventions.md.
- Lint refuses casts, `!`, regex, comments, suppressions, console, null and `.then` chains.
- When a change would duplicate code or need a workaround, restructure first, in its own commit.
- Checks and browser suites are in docs/testing.md. Keep the full output, and never report a pass from truncated output.
- Generated files are not in Git; `pnpm install` and `pnpm check` make them (docs/write-by-hand.md).
- Each fact has one home (docs/conventions.md, Docs). This file only points to them.
- `docs/rules/` is the only home for the system's rules. Change the rule or the Smithy file first, then a failing test, then the code (docs/rules/index.md).
- Out of scope: production credentials and live deployment. Leave the stashes on feat/browser-os-foundation intact.
