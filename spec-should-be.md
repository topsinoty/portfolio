# What the system is supposed to be, and where the code disagrees

Sources: `docs/foundation.md`, `docs/architecture.md`, `docs/conventions.md`, `docs/reference/*`, `AGENTS.md`, and
your decisions in this and earlier sessions. Its companion, `spec-is.md`, describes what the code does.

## Part 1. The intended system

### What it is

A CV that is complete as plain HTML, and that boots, on request, into a real small operating system in the visitor's
browser, built from the same tree. Anyone can run it and change their own copy.

### Principles (foundation.md)

1. **The state is the system.** There is one saved session, the page only draws it, and a reload restores it exactly:
   windows, terminals, transcripts and working folders. This is the reload test.
2. **The CV comes first.** No system code loads before Enter system.
3. **It is a real system.** Bootloader → kernel init → display server. Parts meet only through interfaces.
4. **Each part has one owner** (its folder), and every interface has exactly one provider.
5. **One drawer:** only the display server touches the page. **One journal:** one system log.
6. **The system catches itself.** One host per program. A hung or crashed program is stopped, cleaned up and
   reported.
7. **Client-based.** All logic runs in the browser, and hosting only serves files.
8. **Only what is needed;** native APIs and existing libraries before new code; one implementation per behaviour.

### Code rules (AGENTS.md, conventions.md, your decisions)

- **Logic lives in packages** behind a language-portable contract (Rust today). TypeScript is only a host adapter for
  the DOM, Workers, ports, fetch and storage, and owns no logic.
- **Interfaces are defined only in WIT** (plus `access.toml`), with types generated from them.
- **The system never names an app.** Apps install from the terminal with declared needs, ask permission, and reach
  only what was granted.
- Agnostic authoring: an app can be written in any language with public tools, with no per-language SDK.
- Users build their own OS: behaviour belongs in OS packages, and `scripts/` is a thin host.

### The target model (memory: target system model)

A real client microkernel. Firmware only draws, the kernel and servers run in Workers, there is one Worker per
process, and apps are installed by pkgm with granted needs.

### The app contract, as you described it

"WebAssembly code that exposes a defined API, with methods and structures." That is a component that exports typed
functions and records, and imports typed interfaces that it calls like functions.

## Part 2. Where the code disagrees (ranked)

### 1. "Package" became "step machine", and everything else follows from that _(root cause)_

- **Supposed to be:** a package exposes a defined API (methods and structures) in WIT.
- **Is:** every package (`core@1`, the kernel `os@1`, `files`, `app@1`) exposes one method,
  `step(message) -> list<effect>`, over a giant variant: 14, 41 and 19 cases, plus 8 and 5 for app@1. The real API
  (`normalize`, `spawn`, `stat`, `read` …) is hidden inside variant cases, so it is not functions at all.
  `os/lib/runtime/core/paths.ts` sends `{ tag: "normalize" }` through `step` to normalize a path.
- **Why it happened:** "state is the system" was read as "every package is `step(state, msg)`". But the reload test
  is about the **session** being saved, not about every function being a reducer. A pure function
  (`normalize(path) -> string`) has no state to save.

### 2. Because a step machine cannot wait, async was rebuilt by hand

- **Is:** request ids, `fetch` → `filled`, `call` → `result {id}`, `fs {id}`, `serve` → `reply`, and a replay
  `Journal` (`modules/core/src/journal.rs`, which this repo never uses). These are all workarounds for "a package
  cannot call anything".
- **That leaked into apps.** It is why cowsay needs call ids, JSON strings and a message switch.
- **Supposed to be:** a package calls an import and gets a value. JSPI (`WebAssembly.Suspending`) already works in
  both test browsers (tested), so a component can block on an import in a Worker.

### 3. The service WIT defines nothing

- **Supposed to be:** interfaces exist only in WIT, and types are generated from them.
- **Is:** `os@1.service` (`spawn: func(); kill: func(); wait: func(); …`), `process@1`, `session@1`,
  `packages@1`, `workspace@1` and `program@1` declare functions with **no parameters and no results**. Real
  arguments are JSON strings (`serviceCall.args`), defined only by the TypeScript that serves them. The WIT is a list
  of names, not a contract.

### 4. Four vocabularies for one set of operations

- `core` `call`/`reply`, `app@1` `file-op`, `files-message` and the kernel's `stat`/`list`/`chdir` messages each
  re-describe read/stat/list/write/spawn/wait/kill.
- **Supposed to be:** one implementation per behaviour, and each fact in one place. These should be one typed files
  interface and one typed process interface.

### 5. TypeScript owns logic

- **Supposed to be:** TypeScript is host glue only.
- **Is:** 8.7k lines of TypeScript against 8.3k of Rust. Things that are logic: process cleanup ordering and timers
  (`os/lib/runtime/kernel/process.ts`), the install flow and the prompt (`os/bin/pkgm.ts`,
  `os/lib/runtime/install.ts`, `apps.ts`, `lock.ts`), the transaction API (`os/lib/runtime/filesystem/fs.ts`), and
  the app effect loop (`os/lib/runtime/app.ts`). Part of this is forced by points 1 and 2: when packages cannot call
  out, TypeScript has to orchestrate them.

### 6. Two kinds of program

- **Is:** distro commands (`pkgm`, `reset`) are TypeScript modules on `ProgramContext`, while apps are components
  on app@1. pkgm itself is TypeScript (command, install, lock) around a Rust core, with a second copy of the flow in
  `scripts/pkgm/`.
- **Supposed to be:** one kind of program behind the package contract. Users build their own OS, so `pkgm` should be
  a package like any other.

### 7. The system names an app

- **Supposed to be:** R17.5 says "The system MUST NOT name any app".
- **Is:** `os/lib/runtime/kernel/setup.ts:33` finds the command `"wm"` to start the desktop.

### 8. app@1 cannot import what it declares

- **Is:** `modules/transpile/src/module.rs` refuses every import. So `uses = ['display@1']` cannot be a real import,
  and the app has to use the `call` effect with a string interface name and JSON arguments.
- **Supposed to be:** declared interfaces are imports that the component calls.

### 9. Smaller ones

- "journal" means both the system log and the replay record.
- app@1 repeats display-manager's types (`rect`, `surface-state`).
- `save`/`restore` exist in every contract but the host never calls them for apps. They are dead weight in app@1.
- `ask` access and `workspace@1.effect` are specified but have no implementation (architecture.md, Today).

## Part 3. What would make it coherent

This is a direction, not a plan; you decide.

1. **A package is a component with a real typed API.** `core@1` becomes functions (`normalize: func(input: string,
cwd: option<string>) -> string`). The kernel exposes typed `process` and `files` interfaces (`spawn: func(…) ->
u32`, `read: func(path: string) -> result<list<u8>, error>`).
2. **Imports block through JSPI.** A package that needs I/O imports it, and the host serves it. Request ids,
   fetch/filled, call/result and the replay journal go away.
3. **State stays where the reload test needs it.** The kernel and files keep a `save`/`restore`-able state record,
   because they are the session. Pure packages and apps have no state contract.
4. **One files interface and one process interface,** used by the kernel, pkgm and apps alike.
5. **Every service interface gets real signatures in WIT,** and the JSON `args` string goes away.
6. **pkgm and reset become packages,** so there is one kind of program. TypeScript shrinks to Workers, ports,
   storage, fetch and the DOM.
7. **Apps are what you described:** they export `wasi:cli/run` or their own interface, and import typed interfaces.
8. **The desktop starts by a role, not a name:** whatever provides `display-manager@1`.
