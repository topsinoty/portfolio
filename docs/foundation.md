# Topsinoty

Topsinoty is a CV published as plain HTML that is also the first output of a small operating system running in the
browser. Visitors read the CV, and on a large enough screen they can enter the system that built it, change their own
copy, rebuild the CV and propose their change back.

## Purpose

To present a CV that stands on its own, and to let anyone see, run, change and verify the system that produced it.

## Glossary

- **Release:** One published version of the site, identified by the hash of everything that went into it and kept
  forever.
- **Installation:** A visitor's chosen release together with their local changes and package choices.
- **Snapshot:** A frozen copy of files that cannot change while it is in use.
- **Overlay:** A visitor's edits, stored on top of a release without changing it.
- **Package:** A part built into one release file and installed at an exact version.
- **Lock:** A file that pins every package to an exact version and hash.
- **Interface:** A named, versioned set of methods and events, `name@major`, through which parts and programs talk.
- **Process:** A running program, identified by a process ID.
- **Origin:** A web address's scheme, host and port, which the browser keeps apart from every other.
- **Stub:** A package that does the bare minimum while its real version is unwritten.

## Principles

- The CV comes first. It is complete without the system, is never covered when it loads, and no system code downloads
  until someone chooses Enter system.
- Show real state. Everything shown is what runs or was measured; an unknown value is labelled unknown, and a feature
  that does not exist is not shown.
- Same input, same output. The same snapshot, pinned tools and options produce identical bytes in CI and in a browser,
  so anyone can check the live site against its source.
- Only what is needed. A module, setting or interface exists only because something uses it.
- Unix where it helps. One file tree, plain-text settings, small commands; no claim to be POSIX.
- Plain words. Files, folders, windows and pull requests, with no invented vocabulary.
- No secrets in public. Tokens, secrets and unapproved personal data stay out of repositories, logs and published
  files.
- The visitor owns their copy. Only the visitor decides which of their changes to keep; only the maintainer decides
  what ships on topsinoty.com.
- Each fact has one owner, and nothing infers one fact from another.

## Capabilities

### Publish

- Render the CV from content, profiles and templates with one pure build.
- Serve each release immutably and switch between releases with a single pointer.
- Describe every release in a manifest so it can be verified.

### Run

- Boot a kernel, filesystem, shell, terminal and desktop over the CV after a click.
- Run commands and sandboxed apps as processes with scoped access.
- Grant devices and files only through interfaces the visitor approves.

### Change

- Let the visitor edit any file in their own copy and keep it in browser storage.
- Rebuild the CV from those edits into a private preview.
- Boot a modified installation separately, with recovery that always returns to the published system.

### Share

- Show, export and discard the visitor's changes without an account.
- Turn an approved change into a pull request after the auth service validates it.
- Credit contributors from their merged pull requests.

### Verify

- Rebuild a release and report missing, extra and changed files against its manifest.
- Check fetched bytes against their recorded hashes before use.
