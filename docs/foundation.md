+++
type = 'concept'
+++

# Topsinoty

Topsinoty is a CV published as plain HTML, and the first output of a small operating system that runs in the
browser. The CV is the static version: complete, fast and readable without JavaScript. Enter system starts the
stateful version: a real microkernel and distro that load in the visitor's browser and run the very tree that
produced the CV.

## Purpose

To present a CV that stands on its own, and to let anyone run and change the system that produced it.

## Terms

Every term, part and owner is defined once, in [`ontology.toml`](ontology.toml). Its generated OWL form,
[`ontology.jsonld`](ontology.jsonld), aligns each one to a DOLCE (DUL) category. The docs use those terms and do not
redefine them.

## Principles

- **The state is the system.** The session is written on every change. The page is drawn from it and holds no
  state of its own. Reload test: once Enter system is chosen, a reload of that tab boots back in with no click, and
  the same windows return in the same places, terminals with their transcripts and working folders, until the
  visitor chooses Exit. Persisted files alone do not pass it. A new tab or browser opens on the CV; Enter system then
  resumes the saved session. The one exception is a secret, which lives only in memory.
- **The CV comes first.** It is complete without the system and is never covered when it loads. No system code
  downloads until someone chooses Enter system. Loading the system may take visible time; the static version is the
  fast path.
- **It is a real system.** The stateful version runs only code from its own tree or installation, and its parts meet
  only through interfaces. It boots like one: the bootloader loads the kernel and exits, kernel init starts the
  drivers and the display server, and the display server draws.
- **Each part has one owner.** Every file, fact and interface has exactly one owner in the ontology, and
  `pnpm check:ontology` holds the tree to it. Ownership is set by design, never by leaving things out.
- **One drawer.** Only the display server touches the page. Every other part hands it state or journal lines.
- **One journal.** Every part logs to the kernel's journal. Nothing keeps its own log or a second copy of one.
- **The system catches itself.** Programs run in their own hosts, so none can freeze or crash the tab; one that
  stops answering is stopped, cleaned up and reported. System services are pure packages that turn every input into
  a next state or a failure, so they have nothing to restart. Recovery always stays usable.
- **Client-based.** All system logic runs in the visitor's browser. Hosting only serves files.
- **Show real state.** Everything shown is what runs or was measured. An unknown value is labelled unknown, and a
  feature that does not exist is not shown.
- **Same input, same output.** The same tree, pinned tools and options produce identical files in CI and in a
  browser.
- **Only what is needed.** A module, setting, guard or interface exists only because something uses it. Where a
  maintained library already does the job, it is used instead of new code.
- **Unix where it helps.** One file tree, named places, plain-text settings, small commands; no claim to be POSIX.
- **Plain words.** Files, folders and windows. A new word enters the ontology before it enters the code.
- **No secrets in public.** Tokens, secrets and unapproved personal data stay out of repositories, logs and
  published files.
- **Each fact has one home,** and nothing infers one fact from another.

## Trust

- **The client is free.** A visitor may change, replace or break anything in their own copy. The system never
  protects itself from its own client: inside the tab there are no origin checks, size limits, hash checks or
  duplicate guards whose only purpose is to defend against itself.
- **Publishing happens only through review and CI** on the repository. Nothing in the client can publish.
- **Boundaries inside the tab exist for authority and recovery,** not secrecy. A port grants what it reaches; a host
  contains what crashes.
- **Secrets stay in memory.** A token the visitor provides is held by one service process and handed out only
  through a port. It is never saved and is gone after a reload. The Content Security Policy comes from the site
  Worker's response headers. Identity is not built yet (`requirements.md`, Deferred), but these rules are its place.

## Capabilities

### Publish

- Render the CV from content, profiles and templates with one pure build.
- Serve each release unchanged and switch between releases with a single pointer.
- Credit contributors from their merged pull requests.

### Run

- Boot through bootloader, kernel init and display server, streaming the journal while it boots.
- Isolate every process, carry its messages and grant interfaces only through ports.
- Detect a part that stopped answering, stop it, release what it held and restart or report it.
- Keep the session in one saved state and restore it exactly on reload, until Exit.

### Change

- Let the visitor edit any file in their own copy and keep it in browser storage.
- Discard those edits with `reset`, which always returns to the published release.
- Install packages from a `release.json` URL, checked against their contract.
