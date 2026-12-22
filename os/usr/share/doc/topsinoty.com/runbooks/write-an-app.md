# Write an app

**Purpose.** Make a package that a visitor can install from the terminal and run in a terminal or a window, without
the system knowing it exists.

**When.** Building a program that lives outside this repo, such as a picker or an editor.

**Prerequisites.** A package that builds to one ES module, in its own repo, with a place to publish release files.

**Steps.**

1. Declare the app in its `package.toml`:

   ```toml
   id = 'hello'
   version = '1.0.0'
   stub = false
   license = 'MIT'
   format = 'js-module'
   entry = 'index.js'
   provides = ['app@1']
   requires = []
   commands = ['hello']
   read = ['~']
   write = ['~/.local/state/hello']
   uses = ['display@1', 'workspace@1']
   ```

   `commands` are the names the shell finds on `PATH`. `read` and `write` are absolute or `~` paths. `uses` names
   the interfaces it calls; add `display@1` only if it needs a window. The visitor sees all three before installing.
   The app gets only those paths and declared interfaces; interfaces whose access is `open` need no grant.

2. Export `create(config)` and `restore(state)` from the entry. Each returns an object with `step(message)`, which
   returns a list of effects. A wasm build must export these exact names.

   | Message in                      | When                                              |
   | ------------------------------- | ------------------------------------------------- |
   | `{ init: { args, cwd } }`       | Once, after start                                 |
   | `{ stdin: { data } }`           | The visitor typed                                 |
   | `{ resize: { columns, rows } }` | The terminal or window changed size               |
   | `{ result: { id, value } }`     | A call answered; `error` replaces `value` on fail |
   | `"stop"`                        | Ctrl+C                                            |

   | Effect out                                  | Does                                                     |
   | ------------------------------------------- | -------------------------------------------------------- |
   | `{ write: { text } }`                       | Writes text, with terminal escapes, to the grid          |
   | `{ call: { id, interface, method, args } }` | Calls a granted interface; answered by `result`          |
   | `{ fs: { id, op, path, value } }`           | A file operation on a granted path; answered by `result` |
   | `{ exit: { code } }`                        | Ends the app                                             |

   `op` is `read` (answers bytes), `write` (`value` is text or bytes), `list`, `stat`, `mkdir` or `remove`. Paths are
   absolute; the terminal is a text grid, so an app draws by writing text with terminal escapes.

3. Zip `package.toml` and the entry, and publish the zip with a `release.json` next to it:

   ```json
   { "id": "hello", "version": "1.0.0", "url": "https://…/hello.zip", "size": 767, "sha256": "…" }
   ```

   For a GitHub repo, attach both to a release tagged with the version. Elsewhere, serve
   `<source>/<version>/release.json`, and `<source>/latest/release.json` for the newest.

4. In a terminal, `pkgm install hello <source>`, read what it asks for and answer `y`.

**Verify.** `hello` runs in the terminal, `open hello` runs it in a window, `ps` lists it, `kill` stops it and
`pkgm list` shows what it was granted. A reload brings its window back.

**Roll back.** `pkgm remove hello`.
