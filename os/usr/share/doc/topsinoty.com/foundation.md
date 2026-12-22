# Topsinoty

Topsinoty is a CV published as plain HTML, and the first output of a small operating system that runs in the
browser. The CV is the static version: complete, fast and readable without JavaScript. Enter system starts the
stateful version: a real microkernel and distro that load in the visitor's browser and run the very tree that
produced the CV.

## Purpose

To present a CV that stands on its own, and to let anyone run, change and verify the system that produced it.

## Glossary

- **Static version:** The published pages of a release, served as files. Nothing executes beyond the click that offers
  Enter system.
- **Stateful version:** The system running in a visitor's tab after Enter system. Its session (windows, terminal
  scrollback, working folders, open files) is one saved state that the page only draws.
- **Session state:** The one store the kernel keeps under `~/.local/state`: everything needed to put the session back
  exactly as it was. Each server owns its part of it.
- **Release:** One published version of the site, identified by the hash of everything that went into it and kept
  forever.
- **Distro:** The file tree in `os/`: boot code, configuration, commands, package selection and locks.
- **Installation:** A visitor's chosen release together with their local changes and package choices.
- **Firmware:** The code on the tab's main thread: drivers, the loader, the watchdog and the recovery controls. It
  runs no program code.
- **Display:** The firmware driver that draws windows, the bar and dialogs from what wm and programs send. It keeps
  no state of its own.
- **Driver:** Firmware code that alone touches a browser facility (the DOM, input, storage, devices) and offers it as
  an interface.
- **Kernel:** The process that owns processes, the message router, capabilities and the system state.
- **Host:** The Worker that runs one process.
- **Process:** A running program, with a process ID, isolated in its own host Worker and reachable only by messages.
- **Server:** A process that provides an interface to other processes, such as fs, wm or tty.
- **Port:** A message channel the kernel hands to a process. Holding a port is the right to use what it reaches.
- **Interface:** A named, versioned set of methods and events, `name@major`, offered through ports.
- **Loader:** The firmware part that finds a program's artifact by path and hash, verifies it and starts it in a host.
- **Watchdog:** The firmware part that detects a kernel or host that stopped answering and stops it.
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
- The system catches itself. No program can freeze or crash the tab; a part that stops answering is stopped,
  cleaned up and restarted or reported, and recovery always stays usable.
- Client-based. All system logic runs in the visitor's browser. Hosting only serves bytes and guards trust
  boundaries.
- Show real state. Everything shown is what runs or was measured; an unknown value is labelled unknown, and a feature
  that does not exist is not shown.
- Same input, same output. The same snapshot, pinned tools and options produce identical bytes in CI and in a browser.
- Only what is needed. A module, setting or interface exists only because something uses it.
- Unix where it helps. One file tree, plain-text settings, small commands; no claim to be POSIX.
- Plain words. Files, folders, windows and pull requests, with no invented vocabulary.
- No secrets in public. Tokens, secrets and unapproved personal data stay out of repositories, logs and published
  files.
- Each fact has one owner, and nothing infers one fact from another.

## Trust

- The client is free. A visitor may change, replace or break anything in their own copy. The system never protects
  itself from its own client.
- Publishing is protected only on the server side. The auth service revalidates every proposed change, and review
  and CI decide what ships. No client-side check grants authority.
- Code the visitor did not choose to trust (apps, foreign packages, a modified system) runs on a separate site, so
  the browser keeps it away from the visitor's workspace.
- Boundaries inside the tab exist for authority and recovery, not secrecy: the site origin holds only the visitor's
  own copy.

## Capabilities

### Publish

- Render the CV from content, profiles and templates with one pure build.
- Serve each release immutably and switch between releases with a single pointer.
- Describe every release in a manifest so it can be verified.

### Run

- Boot firmware, then the kernel, servers and programs from verified artifacts of the installation.
- Isolate every process, carry its messages and grant interfaces only through ports.
- Detect a part that stopped answering, stop it, release what it held and restart or report it.
- Keep the session in one saved state and restore it exactly on reload, until Exit.

### Change

- Let the visitor edit any file in their own copy and keep it in browser storage.
- Rebuild the CV from those edits into a private preview.
- Rebuild and reboot a modified installation separately, with recovery that always returns to the published system.

### Share

- Show, export and discard the visitor's changes without an account.
- Turn an approved change into a pull request after the auth service validates it.
- Credit contributors from their merged pull requests.

### Verify

- Rebuild a release and report missing, extra and changed files against its manifest.
- Check every fetched byte against its recorded hash before use.
