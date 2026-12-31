---
type: task
---

# Write an app

Make an app in any language that builds WebAssembly components, and install it from a link. This makes the window
counter in [examples](../examples/index.md) `counter-window`. [How an app works](../apps.md) explains what each part is.
You need neither this repository nor anything from it.

## Prerequisites

- [uv](https://docs.astral.sh/uv/), which runs `oscli`, the
  [Smithy CLI](https://smithy.io/2.0/guides/smithy-cli/cli_installation.html), which compiles contracts, and
  [wasm-tools](https://github.com/bytecodealliance/wasm-tools), which packs.
- Your language's tools. The steps below show Go, with [TinyGo](https://tinygo.org) and
  [wit-bindgen-go](https://github.com/bytecodealliance/go-modules), and TypeScript, with Node.
- A place to serve one file from, which allows other sites to read it. GitHub Pages does. GitHub release downloads do
  not.

```sh
git clone https://github.com/topsinoty/oscli && oscli/install.sh
```

## Point oscli at an OS

An OS serves its system and its contracts from `/assets/system`. For one running locally with `pnpm dev`:

```sh
oscli system http://127.0.0.1:4390/assets/system
oscli remote add system http://127.0.0.1:4390/assets/system
```

These are kept for every app you make. `oscli remote list` shows the remotes.

## Make the folder

```sh
oscli new
```

It asks for:

- the app's name and folder;
- the contracts it calls and serves, as `name` or `remote/name`, from the ones it lists. Leave them empty to choose
  later;
- whether it serves a contract of its own. Answer yes for a service, and it starts `contracts/<name>.smithy`.

The folder then holds `manifest.toml`, `contracts/`, `wit/` and a `README.md` with these steps. `manifest.toml` starts
with small `[limits]`. Raise them if the app needs more.

## Choose what it serves and calls

A window serves `program` and calls `display`. Its window opens on its first Display call, and `Next` waits for the
next event: shown, input or closed.

```sh
cd counter
oscli serve program
oscli call display Next Draw Recall
```

`call` also asks permission for the operations named after the contract, as needs in `manifest.toml`. The visitor sees
every need when installing, and the app has no other rights (S14), so ask for no more than the app calls. A contract
called with no operation named gets all of them; edit `needs` in `manifest.toml` to ask for fewer.

`oscli remove <contract>` takes one away. After editing a contract of your own, `oscli sync` compiles `wit/` again.

To call another app's contract, add the remote it is published at, then call it:

```sh
oscli remote add counter https://example.com/counter
oscli call counter/counter
```

## Write the code

Copy `counter-window/go` or `counter-window/ts` from the [examples](../examples/index.md) into the folder. To write your
own, [From a contract to code](../apps.md#from-a-contract-to-code) says what to export.

## Build it

In Go:

```sh
wit-bindgen-go generate --world module --out bindings --package-root counter/bindings wit
go mod tidy
tinygo build -target=wasm-unknown -gc=precise -no-debug -opt=z -o app.wasm .
```

In TypeScript, write the types of `wit/` and check them, then build:

```sh
npx @bytecodealliance/jco guest-types wit --world-name module -o types
npx tsc
npx esbuild counter.ts --format=esm --outfile=app.js
npx componentize-qjs --wit wit --world module --js app.js --sync --opt-size --stub-wasi -o app.wasm
```

`tsc` reads a `tsconfig.json` with `"include": ["*.ts", "types/**/*.d.ts"]` and `"noEmit": true`. Write the types
again whenever `wit/` changes.

## Pack it

```sh
oscli pack app.wasm
```

This writes `artifact.wasm`, the one file an app is. It refuses an app whose imports and exports are not the contracts
`manifest.toml` declares.

## Publish a contract of your own

A service publishes its contract, so that other apps can call it:

```sh
oscli publish ../counter-remote
```

Serve that folder, and the apps that call the service add it with `oscli remote add`.

## Install it

Serve `artifact.wasm`, then type in a terminal in the OS:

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

- `No OS set`: run `oscli system`.
- `No remotes are configured`: run `oscli remote add`.
- `No remote has a contract named …`: the remotes do not list it. `oscli new` lists what they have.
- `… has no …. It has: …`: a need names an operation the contract does not have.
- `It calls … and needs none of its operations`: every call to it would be refused. Run `oscli call` with the
  operations it calls.
- `smithy rejected the contracts`: a contract of your own does not compile. The message says where.
- `The component imports … which the project does not declare`, or `declares … which the component never exports`:
  the code and `manifest.toml` disagree. Run `oscli serve`, `oscli call` or `oscli remove`, then build again.
- `… is not the contract its catalog pins`: the remote changed the contract. Run `oscli sync`, read what changed and
  build again.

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
