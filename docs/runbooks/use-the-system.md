---
type: task
---

# Use the system

Open the OS, install an app from the terminal, run it, and undo your changes. Everything here happens in your own
copy, in your browser.

## Prerequisites

A window at least 760 px wide, on the site or on [a local build](local-dev.md).

## Enter the system

Choose **Enter system** on the CV. The journal streams while the system boots, then the desktop opens with a
terminal. Until you choose **Exit**, a reload brings back the same windows and terminals.

## Install an app

Run `pkgm install` with the address of the app's published artifact. pkgm shows what the app asks for and installs
only if you answer `y`. pkgm is an ordinary program: it fetches the bytes and hands them to the Packages service
(D05, S02).

## Run it

Type its command, for example `notes`. `open notes` runs it in a window instead of the terminal.

## Remove it

```console
$ pkgm remove notes
```

## Undo your changes

`reset` lists every change you saved and asks before discarding them. Installed apps and the session stay.

```console
$ reset
Reset to release 0.1.0
```

## Check it works

`pkgm list` shows each installed app and what it was granted.

## Troubleshooting

- `Nothing to reset`: you have no saved changes.
- `Reset cancelled. Nothing changed.`: you chose **Keep them**.
- An install failure names a failure kind and the rule it breaks ([Core](../spec/CORE.md)).

## See also

- [Services](../spec/SERVICES.md)
- [Deployment and claims](../spec/DEPLOYMENT.md)
- [Write an app](write-an-app.md)
