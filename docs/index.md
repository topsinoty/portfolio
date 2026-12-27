---
type: concept
---

# topsinoty.com

A CV published as plain HTML that, when you choose **Enter system**, boots into a small operating system running in
your browser. The OS runs the same files that built the CV, and you can change any of them in your own copy.

## Start here

| I want to…                                | Go to                                                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Build and run the site on my machine      | [Run it locally](runbooks/local-dev.md)                                                                     |
| Use the terminal, install and remove apps | [Use the system](runbooks/use-the-system.md)                                                                |
| Write an app that anyone can install      | [Write an app](runbooks/write-an-app.md)                                                                    |
| Look up a contract, rule or setting       | [Specification](spec/README.md), [Interface reference](spec/REFERENCE.md), [Deployment](spec/DEPLOYMENT.md) |
| See every package the system is made of   | [What's in the system](system.md)                                                                           |
| Understand how it works                   | [Foundation](foundation.md), then [Architecture](architecture.md)                                           |
| Change this repository                    | [Conventions](conventions.md) and [Testing](testing.md)                                                     |

## What you can do

### Publish

- Render the CV from content, profiles and templates in one pure build.
- Serve each release unchanged, and switch releases with a single pointer.
- Credit contributors from their merged pull requests.

### Run

- Boot from a declared profile and plan, starting each role by its contract.
- Isolate every process in its own domain, and grant contracts only through links.
- Detect a part that stopped answering, stop it, release what it held, and restart or report it.
- Keep the session in one saved state and restore it exactly on reload, until Exit.

### Change

- Edit any file in the visitor's own copy and keep the edits in browser storage.
- Discard those edits with `reset`, which always returns to the published release.
- Install packages from a released artifact, verified against its pins and contract.
