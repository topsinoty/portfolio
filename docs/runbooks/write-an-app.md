---
type: task
---

# Write an app

Make an app in any language that builds WebAssembly components, and install it from a link. You need neither this
repository nor anything from it: the running OS serves its contracts, and `topsi` reads them from there.

## Prerequisites

- [uv](https://docs.astral.sh/uv/), which runs `topsi`.
- Your language's tools. The steps below show Go, with [TinyGo](https://tinygo.org),
  [wit-bindgen-go](https://github.com/bytecodealliance/go-modules) and
  [wasm-tools](https://github.com/bytecodealliance/wasm-tools), and TypeScript, with esbuild and
  [componentize-qjs](https://github.com/andreiltd/componentize-qjs).
- A place to serve one file from, which allows other sites to read it. GitHub Pages does. GitHub release downloads do
  not.

```sh
alias topsi='uvx --from git+https://github.com/topsinoty/portfolio#subdirectory=tools/topsi topsi'
```

`topsi` asks the deployed OS. For one that runs elsewhere, set `TOPSI_SYSTEM`, for example to
`http://127.0.0.1:4390/assets/system`.

## Make the folder

```sh
topsi new notes
cd notes
```

This makes a window. `--kind command` makes a command for the terminal, and `--kind service` something other apps call.
The folder holds `manifest.toml`, which says what the app provides, calls and asks for (M01), `contracts/`, which says what
each operation does, and `wit/`, which your language's tools read. The world to build for is `module`.

## Use more of the system

```sh
topsi add files Read Write
```

This adds the contract and asks for the right to call those two operations. The visitor sees every right you ask for,
so ask for no more than you call.

An app that calls another app's contract, or brings one of its own, adds the Smithy file by its path or link:

```sh
topsi add https://example.com/tally.smithy Add      # call it
topsi add tally.smithy --serve                      # implement it
```

A contract of your own has a namespace of its own, never `os` (C04), and needs the
[Smithy CLI](https://smithy.io/2.0/guides/smithy-cli/cli_installation.html).

## Write the code

Copy one from the [examples](../examples/index.md): `docs/examples/notes/go` or `docs/examples/notes/ts` is a whole app.
Then build it.

In Go:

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

## Pack it

```sh
topsi check
topsi pack app.wasm
```

`check` says what the OS would refuse. `pack` writes `artifact.wasm`, the one file an app is.

## Install it

Serve `artifact.wasm`, then type in a terminal in the OS:

```text
pkgm install https://example.com/artifact.wasm
pkgm allow notes
notes
```

`install` shows what the app asks for, and the app has no rights until you allow it (L11). It stays installed, and allowed, after a
reload (S14). `pkgm list` shows what is installed and `pkgm remove notes` removes it.

## Check it works

The window opens, and a note you enter is still there after a reload.

## Troubleshooting

- `refused MISSING` from `pkgm install` means that nothing answers at that address, or that its server does not let other sites
  read it.
- `refused INVALID` means that the file is not what its manifest says. Run `topsi check`, and pack it again.
- `refused MISSING` for the app's name means that it is not allowed yet.
- `refused DENIED` from a call means that the manifest does not ask for that operation, or that it is one of the platform's own,
  such as `os.storage#Storage`, which no installed app may use.
- `topsi` says that the system has another version of a contract: run `topsi sync`, read what changed in `contracts/` and
  build again.

## See also

- [Rules](../rules/index.md)
- [Contracts](../contracts.md)
- [Examples](../examples/index.md)
