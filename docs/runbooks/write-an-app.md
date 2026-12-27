---
type: task
---

# Write an app

Make a module that a visitor installs from the terminal and runs, without the system knowing it exists. An app is an
artifact: its manifest, its image and one contract bundle for each contract it names (M02). Admission is the same for
every module, so an app takes the path the system's own programs take (M04, S05).

## Prerequisites

- A language that builds the image format the profile declares. [Examples](../examples/index.md) has the same app in
  three languages.
- A repository of its own and a place to serve the artifact.

## Choose what it exports

An app that runs as a command exports `os.program#Program` (S05). An app that serves other modules exports its own
contract, which is added to `spec/` first. No universal lifecycle method is required (M04).

## Declare the manifest

The manifest binds the profile, the image pin, its import aliases, its exports, the target and action pairs it needs,
and its resource limits (M01). An import names a role by contract, never the module that provides it. The format is
the one the profile declares ([Deployment](../spec/DEPLOYMENT.md)).

## Write the code

Implement the exported operations with the signatures in the [interface reference](../spec/REFERENCE.md). Call
imported roles only through the links the kernel grants (I01–I07). A failure is one of the specification's failure
kinds.

## Publish the artifact

Serve the manifest, the image and the bundles together from any host. The artifact holds exactly those files (M02).

## Install it

In a terminal in the OS, run `pkgm install <url>` with the artifact's address. Read the needs it asks for and answer
`y`.

## Check it works

- Its command runs in a terminal.
- `pkgm list` shows the app and what it was granted.

## Troubleshooting

- To uninstall, run `pkgm remove <id>`.
- An install failure names a failure kind and the rule it breaks ([Core](../spec/CORE.md)).

## See also

- [Core](../spec/CORE.md)
- [Services](../spec/SERVICES.md)
- [Examples](../examples/index.md)
