---
type: task
---

# Write an app

Make an app in any language that builds WebAssembly components, and install it from a link. This makes the window
counter in [examples](../examples/index.md) `counter-window`. [How an app works](../apps.md) explains what each part is.
You need neither this repository nor anything from it.

## Prerequisites

- `oscli`, which needs Python 3.12, the [Smithy CLI](https://smithy.io/2.0/guides/smithy-cli/cli_installation.html)
  (and so Java) to compile contracts, and [wasm-tools](https://github.com/bytecodealliance/wasm-tools) to pack.
- Your language's tools. The steps below show Go, with [TinyGo](https://tinygo.org) and
  [wit-bindgen-go](https://github.com/bytecodealliance/go-modules), and TypeScript, with Node.
- A place to serve one file from, which allows other sites to read it. GitHub Pages does. GitHub release downloads do
  not.

```sh
git clone https://github.com/topsinoty/oscli && oscli/install.sh
```

## Point oscli at an OS

An app takes every contract it calls or serves from the system it runs on. topsinoty.com's is published at
`https://topsinoty.github.io/topsi-os`, and a site serves the one it boots from `/assets/system`, as `pnpm dev` does:

```sh
oscli remote add -g os http://127.0.0.1:4390/assets/system
oscli system -g os
```

`-g` keeps them in your configuration, and every project you make starts with them in its `manifest.toml`.
`oscli config` shows them.

## Make the folder

```sh
oscli new -n counter -s program -c display
```

The flags say what it is: its name (`-n`), the contracts it serves (`-s`) and calls (`-c`), and whether it serves a
contract of its own (`-o`, for a service, which starts a bare `contracts/<name>.smithy`). `oscli new -h` lists them
all. What no flag says is asked, or left empty where nobody can answer.

The folder then holds `manifest.toml`, `src/` for the code, `modules/` with what oscli makes, and a `README.md` with
these steps. `manifest.toml` starts with small `[limits]`. Raise them if the app needs more.

## Choose what it serves and calls

A window serves `program` and calls `display`. Its window opens on its first Display call, and `Next` waits for the
next event: shown, input or closed.

```sh
cd counter
oscli call display Next Draw Recall
```

`call` asks permission for exactly the operations named, as needs in `manifest.toml`, or for all of them with `-a`. The
visitor sees every need when installing, and the app has no other rights (S14), so ask for no more than the app calls.
A contract is kept as `remote/name@version`: the newest version, unless you name one as `display@0.7.0`.

`oscli remove <contract>` takes one away. After editing a contract of your own, `oscli sync` compiles `modules/wit/`
again.

To call another app's contract, add the remote it is published at, then call it:

```sh
oscli remote add counter https://example.com/counter
oscli call counter/counter Get Add
```

## Write the code

Copy `counter-window/go` or `counter-window/ts` from the [examples](../examples/index.md) into `src/`. To write your
own, [From a contract to code](../apps.md#from-a-contract-to-code) says what to export.

## Build it

In Go, from `src/`:

```sh
wit-bindgen-go generate --world module --out bindings --package-root counter/bindings ../modules/wit
go mod tidy
tinygo build -target=wasm-unknown -gc=precise -no-debug -opt=z -o ../modules/app.wasm .
```

In TypeScript, from `src/`, write the types of the WIT and check them, then build:

```sh
npx @bytecodealliance/jco guest-types ../modules/wit --world-name module -o types
npx tsc
npx esbuild counter.ts --format=esm --outfile=../modules/app.js
npx componentize-qjs --wit ../modules/wit --world module --js ../modules/app.js --sync --opt-size --stub-wasi -o ../modules/app.wasm
```

`tsc` reads a `tsconfig.json` with `"include": ["*.ts", "types/**/*.d.ts"]` and `"noEmit": true`. Write the types
again whenever `modules/wit/` changes.

## Pack it

```sh
oscli pack modules/app.wasm
```

This writes `modules/artifact.wasm`, the one file an app is. It refuses an app whose imports and exports are not the
contracts `manifest.toml` declares.

## Publish a contract of your own

A service publishes its contract, so that other apps can call it:

```sh
oscli publish ../counter-remote
```

Serve that folder, and the apps that call the service add it with `oscli remote add`. Publishing again keeps every
version already there, and refuses a changed contract under a version it already has: raise the contract's `version`.

To work against a local copy of someone's remote, add your own address under the same name with `-g`. It replaces the
project's on your machine, and oscli says so.

## Install it

Serve `modules/artifact.wasm`, then type in a terminal in the OS:

```text
pkgm install https://example.com/artifact.wasm
pkgm allow counter
counter
```

`install` shows what the app asks for, and the app has no rights until you allow it (S14). It stays installed, and
allowed, after a reload (S14). `pkgm list` shows what is installed and `pkgm remove counter` removes it.

## Check it works

The window shows 0. Enter `5`, and it shows 5. After a reload, it still shows 5.

## Troubleshooting

From `oscli`:

- `No system set`: run `oscli system <remote>`.
- `No remotes are configured`: run `oscli remote add -g`.
- `No remote has a contract named …`, or `… has no version …`: the remotes do not list it. `oscli new` lists what they
  have.
- `Name the operations it calls, or -a for every one`: `oscli call` needs at least one operation.
- `… has no …. It has: …`: a need names an operation the contract does not have.
- `It calls … and needs none of its operations`: every call to it would be refused. Run `oscli call` with the
  operations it calls.
- `smithy rejected the contracts`: a contract of your own does not compile. The message says where.
- `The component imports … which the project does not declare`, or `declares … which the component never exports`:
  the code and `manifest.toml` disagree. Run `oscli serve`, `oscli call` or `oscli remove`, then build again.
- `… is not the contract its catalog pins`: the remote changed the contract. Run `oscli sync`, read what changed and
  build again.
- `… is already published with other contents`: raise the `version` of the contract you changed, then publish.

From `pkgm`:

- `refused MISSING` from `pkgm install` means that nothing answers at that address, or that its server does not let
  other sites read it.
- `refused INVALID` means that the file is not what its manifest says. Pack it again.
- `refused MISSING` for the app's name means that it is not allowed yet.
- `refused DENIED` from a call means that the manifest does not ask for that operation, or that it is one of the
  platform's own, such as `os.storage#Storage`, which no installed app may use.

## See also

- [How an app works](../apps.md)
- [Examples](../examples/index.md)
- [Rules](../rules/index.md)
- [Contracts](../contracts.md)
