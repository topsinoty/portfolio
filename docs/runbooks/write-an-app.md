---
type: task
---

# Write an app

**Purpose.** Make a package that a visitor can install from the terminal and run in a terminal or a window, without
the system knowing it exists.

**When.** Building a program that lives outside this repo, such as a picker or an editor.

**Prerequisites.** A package that builds to one WebAssembly component exporting `topsi:app/app@1.0.0`
(`os/share/interfaces/app@1.wit`), in its own repo, with a place to publish release files. Any language that builds a
component works; `docs/examples/` has cowsay, screen and notes in TypeScript, Python and Rust, each a folder you
can copy into an empty repository and build with public tools.

**Steps.**

1. Declare the app in its `package.toml`. It MUST provide `app@1`:

   ```toml
   id = 'hello'
   version = '1.0.0'
   format = 'component'
   provides = ['app@1']
   requires = []
   commands = ['hello']
   read = ['~']
   write = ['STATE_DIR/hello']
   uses = ['display@1', 'workspace@1']
   ```

   `commands` are the names the shell finds on `PATH`. `read` and `write` are absolute or `~` paths, or a named place such as `STATE_DIR` with an optional path inside it. `uses` names
   the interfaces it calls; add `display@1` only if it needs a window. The visitor sees all three before installing.
   The app gets only those paths and declared interfaces; interfaces whose access is `open` need no grant.

2. Implement the `instance` resource of `app@1`: `create`, `restore(state)`, `step(message)` returning a list of
   effects, and `save()`. The WIT file is the contract; generate bindings from it with your language's tool.

   | Message in       | When                                                  |
   | ---------------- | ----------------------------------------------------- |
   | `init(init)`     | Once, after start, with `args` and `cwd`              |
   | `stdin(string)`  | The visitor typed                                     |
   | `resize(size)`   | The terminal or window changed size                   |
   | `result(answer)` | A call or file request answered, by `id`, or an error |
   | `stop`           | Ctrl+C                                                |

   | Effect out           | Does                                                     |
   | -------------------- | -------------------------------------------------------- |
   | `write(string)`      | Writes text, with terminal escapes, to the grid          |
   | `call(service-call)` | Calls a granted interface; answered by `result`          |
   | `fs(file-request)`   | A file operation on a granted path; answered by `result` |
   | `exit(s32)`          | Ends the app                                             |

   `op` is `read` (answers bytes), `write`, `list`, `stat`, `mkdir` or `remove`. Paths are absolute; the terminal is
   a text grid, so an app draws by writing text with terminal escapes. The component may import only the interfaces
   it declares; pkgm refuses any other import and any export that does not match the WIT, naming the field.

3. Publish the component and a `release.json` that MUST carry the `package.toml` fields inline plus `wasm`, the
   component's URL, and MUST validate against `os/share/schemas/release.schema.json`:

   ```json
   {
     "id": "hello",
     "version": "1.0.0",
     "format": "component",
     "provides": ["app@1"],
     "requires": [],
     "commands": ["hello"],
     "read": ["~"],
     "write": ["STATE_DIR/hello"],
     "uses": ["display@1", "workspace@1"],
     "wasm": "https://…/hello.wasm"
   }
   ```

   Serve both from any host. `<url>` is the address of the `release.json` itself.

4. In a terminal, `pkgm install <url>`, read what it asks for and answer `y`.

**Verify.** `hello` runs in the terminal, `open hello` runs it in a window and `pkgm list` shows what it was
granted. A reload brings its window back.

**Roll back.** `pkgm remove hello`.
