---
type: reference
---

# Examples

Three apps, each written in TypeScript, Python and Rust. The three versions of one app behave the same:
`pnpm examples` builds all nine components and feeds each the same messages, and the test fails if any version
answers differently. The system test then installs them in a browser.

| App      | Shows                                                                       | Run it                         |
| -------- | --------------------------------------------------------------------------- | ------------------------------ |
| `cowsay` | Arguments in, text out, exit code                                           | `cowsay hello`                 |
| `screen` | A window of its own (`display@1`): draws, reacts to keys, redraws on resize | `open screen`                  |
| `notes`  | Files under `STATE_DIR/notes`, a command mode and an interactive mode       | `notes add milk`, `open notes` |

Each language builds with its own tool: TypeScript with `componentize-js`, Python with `componentize-py`, Rust with
`cargo` and `wasm-tools`. Each reads its bindings from `os/share/interfaces/app@1.wit`.

## cowsay

=== "TypeScript"

    ```ts
    --8<-- "cowsay/ts/app.ts"
    ```

=== "Python"

    ```python
    --8<-- "cowsay/py/app.py"
    ```

=== "Rust"

    ```rust
    --8<-- "cowsay/rust/src/lib.rs"
    ```

The package description is the same for all three:

```toml
--8<-- "cowsay/package.toml"
```

## screen and notes

The sources sit next to this page in `screen/` and `notes/`, one folder per language. `notes` shows the fs effect:
it asks for a file with an id and gets the answer back as a `result` message with the same id.
