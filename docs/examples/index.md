---
type: reference
---

# Examples

Three apps, each written in TypeScript, Python and Rust. The three versions of one app behave the same:
`pnpm test examples` builds all nine components and feeds each the same messages, and the test fails if any version
answers differently. The system test then installs them in a browser.

| App      | Shows                                                                       | Run it                         |
| -------- | --------------------------------------------------------------------------- | ------------------------------ |
| `cowsay` | Arguments in, text out, exit code                                           | `cowsay hello`                 |
| `screen` | A window of its own (`display@1`): draws, reacts to keys, redraws on resize | `screen`                       |
| `notes`  | Files under `STATE_DIR/notes`, a command mode and an interactive mode       | `notes add milk`, `notes list` |

`journal/ts/` is the Journal service written in TypeScript. The build packs it with the manifest of
`modules/journal`, and the platform tests run the same cases on it and on the Rust build (F03).

## Start your own

Each language folder stands alone: copy one, such as `cowsay/rust/`, to the root of an empty repository, put the
app's `package.toml` beside it, and build it with public tools only. Every build reads one file, `app@1.wit`: the
`app@1` interface with the `core@1` types it uses nested inside. `pnpm contracts` writes it to `os/share/wit/app@1.wit`
in [topsinoty/portfolio](https://github.com/topsinoty/portfolio), and every release of the site serves it at
`_os/share/wit/app@1.wit`. Download it next to `package.toml`. Each build writes `build/package.wasm`:

=== "TypeScript"

    Needs Node and, installed as dev dependencies, the npm packages `@bytecodealliance/jco@1.44.0`,
    `@bytecodealliance/componentize-js@0.25.1` and `esbuild@0.28.2`.

    ```sh
    npx esbuild app.ts --bundle --format=esm --outfile=build/app.js
    npx jco componentize build/app.js --wit app@1.wit --world-name topsi:app/application \
      --disable stdio random clocks http fetch-event -o build/package.wasm
    ```

    `app.ts` imports its types from the WIT package `topsi:app/app@1.0.0`. To check them, generate them with
    `npx jco guest-types app@1.wit --world-name topsi:app/application -o types` and include `types/` in
    `tsconfig.json`.

=== "Python"

    Needs `uv`; the first run downloads `componentize-py` from PyPI.

    ```sh
    uvx componentize-py==0.26.0 -d app@1.wit -w topsi:app/application componentize --stub-wasi \
      -p . -o build/package.wasm app
    ```

=== "Rust"

    Needs `cargo` with the `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`) and
    `wasm-tools` (`cargo install --locked wasm-tools`). `wit-bindgen` comes from crates.io and reads `app@1.wit`
    beside `Cargo.toml`.

    ```sh
    cargo build --release --target wasm32-unknown-unknown
    wasm-tools component new target/wasm32-unknown-unknown/release/example_cowsay.wasm -o build/package.wasm
    ```

The component MUST import nothing beyond what `package.toml` declares, so the TypeScript build disables the WASI
features and the Python build stubs them. To publish, add `wasm = 'package.wasm'` to `package.toml` and serve the
two files side by side ([Write an app](../runbooks/write-an-app.md), step 3).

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
