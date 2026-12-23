# Topsinoty

Topsinoty is a CV published as plain HTML, and the first output of a small operating system that runs in the
browser. The CV is the static version: complete, fast and readable without JavaScript. Enter system starts the
stateful version: a real microkernel and distro that load in the visitor's browser and run the very tree that
produced the CV.

## Purpose

To present a CV that stands on its own, and to let anyone run and change the system that produced it.

## Glossary

- **Static version:** The published pages of a release, served as files. Nothing executes beyond the click that offers
  Enter system.
- **Stateful version:** The system running in a visitor's tab after Enter system. Its session (windows, terminal
  scrollback, working folders, open files) is one saved state that the page only draws.
- **Session state:** The one store the kernel keeps under `~/.local/state`: everything needed to put the session back
  exactly as it was. Each owner (kernel, compositor, terminal view) keeps its part in it.
- **Release:** One published version of the site, identified by the hash of everything that went into it and kept
  forever.
- **Distro:** The file tree in `os/`: boot code, configuration, commands, package selection and locks.
- **Installation:** A visitor's chosen release together with their local changes.
- **Firmware:** The code on the tab's main thread: the compositor, drivers, the loader, the watchdog and the recovery
  controls. It runs no command or app code.
- **Compositor:** The firmware part that owns the DOM, windows, focus, keys and workspaces through the pure wm package,
  and draws terminals, the bar and dialogs. It saves its state through the kernel.
- **Driver:** Firmware code that alone touches a browser facility (the DOM, input, storage, devices) and offers it as
  an interface.
- **Kernel:** The process that owns processes, the message router, capabilities, the filesystem and the system state.
- **Host:** The Worker that runs one process.
- **Process:** A running program, with a process ID, isolated in its own host Worker and reachable only by messages.
- **Port:** A message channel the kernel hands to a process. Holding a port is the right to use what it reaches.
- **Interface:** A named, versioned contract, `name@major`: the WIT types a package exports, and the methods and
  events offered through ports.
- **Loader:** The firmware part that finds a program's artifact by path and hash, verifies it and starts it in a host.
- **Watchdog:** The firmware part that detects a kernel or host that stopped answering or went over its memory
  budget, and stops it. The kernel runs the same watch for every other host. Settings: `/etc/watchdog.toml`.
- **Snapshot:** A frozen copy of files that cannot change while it is in use.
- **Overlay:** A visitor's edits, stored on top of a release without changing it.
- **Package:** A part built into one release file and installed at an exact version.
- **Lock:** A file that pins every package to an exact version and hash.
- **Stub:** A package that does the bare minimum while its real version is unwritten.

## Principles

- The state is the system. The session is one saved state, written on every change; the page is drawn from it and
  holds none of its own. Reload test: once Enter system is chosen, a reload of that tab boots back in with no click,
  and the same windows return in the same places, terminals with their scrollback and working folder, until the
  visitor chooses Exit. Persisted files alone do not pass it. A new tab or browser opens on the CV; Enter system then
  resumes the saved session.
- The CV comes first. It is complete without the system, is never covered when it loads, and no system code downloads
  until someone chooses Enter system. Loading the system may take visible time; the static version is the fast path.
- It is a real system. The stateful version executes only code it loaded from its own tree or installation, by hash,
  and its parts meet only through interfaces.
- The system catches itself. Commands and apps run in their own Workers, so none can freeze or crash the tab; one
  that stops answering is stopped, cleaned up and reported. System services are pure packages that turn every input
  into a next state or a failure, so they have nothing to restart. Recovery always stays usable.
- Client-based. All system logic runs in the visitor's browser. Hosting only serves bytes and guards trust
  boundaries.
- Show real state. Everything shown is what runs or was measured; an unknown value is labelled unknown, and a feature
  that does not exist is not shown.
- Same input, same output. The same snapshot, pinned tools and options produce identical bytes in CI and in a browser.
- Only what is needed. A module, setting or interface exists only because something uses it.
- Unix where it helps. One file tree, plain-text settings, small commands; no claim to be POSIX.
- Plain words. Files, folders and windows, with no invented vocabulary.
- No secrets in public. Tokens, secrets and unapproved personal data stay out of repositories, logs and published
  files.
- Each fact has one owner, and nothing infers one fact from another.

## Trust

- The client is free. A visitor may change, replace or break anything in their own copy. The system never protects
  itself from its own client.
- Publishing happens only through review and CI on the repository. Nothing in the client can publish.
- Boundaries inside the tab exist for authority and recovery, not secrecy: the site origin holds only the visitor's
  own copy.

## Capabilities

### Publish

- Render the CV from content, profiles and templates with one pure build.
- Serve each release immutably and switch between releases with a single pointer.
- Describe every release in a manifest, and serve a release only when its files match it.
- Credit contributors from their merged pull requests.

### Run

- Boot firmware, then the kernel and programs from verified artifacts of the installation.
- Isolate every process, carry its messages and grant interfaces only through ports.
- Detect a part that stopped answering, stop it, release what it held and restart or report it.
- Keep the session in one saved state and restore it exactly on reload, until Exit.

### Change

- Let the visitor edit any file in their own copy and keep it in browser storage.
- Discard those edits with `reset`, which always returns to the published release.
- Check every fetched byte against its recorded hash before use.
