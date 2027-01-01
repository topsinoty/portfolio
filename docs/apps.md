---
type: concept
---

# How an app works

An app is one WebAssembly component and its manifest, packed into one file, `artifact.wasm`. Nothing in it is a `main`
that the OS starts. The app serves contracts, and the OS, or another app, calls their operations. The app calls the
contracts it depends on in the same way. The language it is written in makes no difference (F03).

`oscli` sets up an app's folder, keeps its contracts and packs it. [Write an app](runbooks/write-an-app.md) is the
procedure.

## Where contracts come from

A project names its remotes, URLs or local folders, in `[remotes]` of its `manifest.toml`:

- A **remote** serves `contracts/catalog.json`, which lists every version of each contract it owns with its pin, and
  `contracts/smithy/<name>@<version>.smithy`. Each module's owner publishes its own contracts as a remote.
- The **system** is the remote `system` names in the manifest, the OS the app is made for. It also serves
  `profile.toml`, which names the profile, and `types.smithy`, the `os.types` shapes that every contract shares, pinned
  by the profile. A running OS serves itself from `/assets/system`, with the contracts the host owns, and the remote of each module it runs, as its owner published it, from `/assets/system/remotes/<module>`.

An app may bring a contract the OS does not know, such as a service of its own (C04). `oscli publish` adds such a
contract to a remote, and the apps that call it add that remote.

## What is in an app's folder

| Path                      | What it is                                                                                                                                            | In Git |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `manifest.toml`           | Its `system` and `[remotes]`, the contracts it calls (`dependencies`) and serves (`exports`) as `remote/name@version`, its `needs` and `limits` (M01) | yes    |
| `contracts/<name>.smithy` | A contract of the app's own. Every one is served                                                                                                      | yes    |
| `src/`                    | Its code                                                                                                                                              | yes    |
| `modules/contracts/`      | The shared types and the contracts it calls or serves, fetched                                                                                        | no     |
| `modules/wit/`            | The contracts as WIT, for the language's tools. The world is `module`                                                                                 | no     |
| `modules/artifact.wasm`   | The packed app                                                                                                                                        | no     |

`oscli sync` and `oscli pack` fetch what is not in Git again, so a fresh clone builds.

## Three kinds of app

What an app serves decides what it is and who calls it.

| Kind        | Serves                | Calls             | Called by                                                      |
| ----------- | --------------------- | ----------------- | -------------------------------------------------------------- |
| Application | `system/program`      | `system/display`  | Anything that spawns it; its first display call opens a window |
| Command     | `system/program`      | anything it needs | A terminal spawns it with the words after its name (S05)       |
| Service     | a contract of its own | anything it needs | Other apps, through that contract                              |

An application waits for its next event, `shown`, `input` or `closed`, with `display.next`, draws by calling
`display.draw` with a [surface](glossary.md#surface), and reads what it last drew with `display.recall`, which is how
it is the same after a reload (S14). It returns from `run` when its window is closed. Each window has a process of its own (S13).

## From a contract to code

A Smithy service becomes one WIT interface, and each operation one function. This contract:

```smithy
namespace example.counter

service Counter {
    version: "0.1.0"
    operations: [Add]
    errors: [Rejected, Interrupted]
}

operation Add {
    input := { @required amount: Integer }
    output := { @required count: Integer }
}
```

becomes

```wit
package example:counter@0.1.0;

interface counter {
    add: func(amount: s32) -> result<s32, error>;
}
```

- The interface is named after the service, in kebab case, and so is the package, under the first part of the
  namespace: `example:counter`.
- The input members become the arguments, **in alphabetical order**, not the order they are written in.
- An output with one member becomes that member's type. An output with several becomes a record, and an operation
  with no output returns nothing.
- Every operation can fail with the shared `error`. Errors come from `os.types`, such as `Rejected` and `Interrupted`.
- `String`, `Integer`, `Boolean` and `Blob` become `string`, `s32`, `bool` and `list<u8>`, and a member without
  `@required` becomes an `option`. `Number` is not a Smithy type.

In TypeScript the app imports what it calls from the interface's full name, and exports an object named after each
interface it serves, in camel case, with one function per operation:

```ts
import { add } from 'example:counter/counter@0.1.0'; // a command that calls the counter

export const counter = { add: (amount: number) => amount }; // the service that serves it
```

A function returns the result's value, and throws to return its error. In Go, `wit-bindgen-go` writes a package per
interface. The app sets `<package>.Exports.<Operation>` and calls `<package>.<Operation>`.

The [examples](examples/index.md) are whole apps of each kind.

## See also

- [Write an app](runbooks/write-an-app.md)
- [Contracts and modules](rules/contracts.md)
- [Contracts](contracts.md)
