---
type: task
---

# Write an app

Make a module that runs in the OS without the system knowing it exists. An app is an artifact: its manifest, its image
and one contract bundle for each contract it names (M02). Admission is the same for
every module, so an app takes the path the system's own programs take (M04, S05).

## Prerequisites

- A language that builds the image format the profile declares.
- A repository of its own.

## Choose what it exports

An app that runs as a command exports `os.program#Program` (S05). An app with a window exports
`os.application#Application` and draws through `os.display#Display` (S12, S13). An app that serves other modules exports
its own contract. The system trusts only contracts in its own catalog, so add the Smithy file to this repository first.
No universal lifecycle method is required (M04).

## Declare the manifest

The manifest binds the profile, the image pin, its import aliases, its exports, the target and action pairs it needs,
and its resource limits (M01). An import names a role by contract, never the module that provides it. The format is
the one the profile declares ([Deployment](../deployment.md)).

## Write the code

Implement the exported operations with the signatures in the [contract reference](../contracts.md). Call
imported roles only through the links the kernel grants (I01–I07). A failure is one of the
[failure kinds](../rules/foundation.md#failure-vocabulary).

## Pack the artifact

`tools/pack` puts the manifest and the contract bundles into the component, as one file (M02):

```sh
go run ./tools/pack component.wasm manifest.toml artifact.wasm
```

## Install it

In a terminal in the OS, run `pkgm install <path>`, with the path of the artifact in Files. Nothing can put a file
there yet ([Today](../architecture.md#today)). To ship the module with the system instead, add it to `seeds` in
`os/etc/plan.toml`.

## Check it works

The terminal shows `exit 0` for the install, and the program's name then runs it.

## Troubleshooting

- `exit 1` means the install was refused: the file is missing, or the artifact does not match its pins or contracts.
- `exit 2` means the command was typed wrong.

## See also

- [Rules](../rules/index.md)
- [Contracts](../contracts.md)
