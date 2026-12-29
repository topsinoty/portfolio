# topsi

Make an app for the browser OS at [topsinoty.com](https://topsinoty.com), in any language that builds WebAssembly
components.

## Install

With [uv](https://docs.astral.sh/uv/):

```sh
uv tool install git+https://github.com/topsinoty/topsi
```

Packing also needs [wasm-tools](https://github.com/bytecodealliance/wasm-tools), and a contract of your own needs the
[Smithy CLI](https://smithy.io/2.0/guides/smithy-cli/cli_installation.html).

## Make an app

```sh
topsi new notes        # a window; or --kind command, or --kind service
cd notes
```

The folder holds `manifest.toml`, what the app provides, calls and asks for; `contracts/`, what each operation does; and
`wit/`, which your language's tools read. The world to build for is `module`.

Write the code, or copy [examples/notes/go](examples/notes/go) or [examples/notes/ts](examples/notes/ts), and build it.

In Go, with [TinyGo](https://tinygo.org) and
[wit-bindgen-go](https://github.com/bytecodealliance/go-modules):

```sh
wit-bindgen-go generate --world module --out bindings --package-root notes/bindings wit
go mod tidy
tinygo build -target=wasm-unknown -gc=conservative -no-debug -opt=z -o app.wasm .
```

In TypeScript:

```sh
npx esbuild notes.ts --format=esm --outfile=app.js
npx componentize-qjs --wit wit --world module --js app.js --sync --opt-size --stub-wasi -o app.wasm
```

Then pack it:

```sh
topsi check            # says what the OS would refuse
topsi pack app.wasm    # writes artifact.wasm, the one file an app is
```

## Install it in the OS

Serve `artifact.wasm` from a place that lets other sites read it, such as GitHub Pages. In a terminal in the OS:

```text
pkgm install https://example.com/artifact.wasm
pkgm allow notes
notes
```

## Contracts

```sh
topsi add files Read Write                          # use one of the system's
topsi add https://example.com/tally.smithy Add      # call another app's
topsi add tally.smithy --serve                      # implement one of your own
topsi sync                                          # move to the contracts topsi has now
```

[examples/tally](examples/tally) is a service in TypeScript, a command in Go that calls it, and the contract they share.

`topsi` holds the system's contracts, so upgrade it to get newer ones. To use those of an OS that runs elsewhere, set
`TOPSI_SYSTEM` to where it serves them, for example `http://127.0.0.1:4390/assets/system`.
