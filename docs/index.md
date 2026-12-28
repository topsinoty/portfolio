---
type: concept
---

# topsinoty.com

A CV published as plain HTML that, when you choose **Enter system**, boots into a small operating system running in
your browser.

## Start here

| I want to…                           | Go to                                                                                                       |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Build and run the site on my machine | [Run it locally](runbooks/local-dev.md)                                                                     |
| Write an app that anyone can install | [Write an app](runbooks/write-an-app.md)                                                                    |
| Look up a contract, rule or setting  | [Specification](spec/README.md), [Interface reference](spec/REFERENCE.md), [Deployment](spec/DEPLOYMENT.md) |
| See how the code is connected        | [What's in the system](system.md)                                                                           |
| Understand how it works              | [Foundation](foundation.md), then [Architecture](architecture.md)                                           |
| Change this repository               | [Conventions](conventions.md) and [Testing](testing.md)                                                     |

## What you can do

### Publish

- Render the CV from content, profiles and templates in one pure build.
- Serve the CV and the system as static files from any file server.

### Run

- Boot from a declared profile and plan, starting each role by its contract.
- Isolate every process in its own domain, and grant contracts only through links.
- Run a program without holding the desktop, and stop it by closing its window.
- Keep the session in one saved state and restore it exactly on reload, until Exit.
- Clear the desktop with `reset`.

### Change

- Replace a module with another that meets the same contract, by naming it in the plan.
- Check an artifact against its pins and contract before anything in it runs.

What does not work yet is in [Architecture, Today](architecture.md#today).
