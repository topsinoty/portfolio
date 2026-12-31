---
type: concept
---

# Foundation

Topsinoty is a CV published as plain HTML, and the first output of a small operating system that runs in the
browser. The static version is the CV itself: complete, fast and readable without JavaScript. Choosing Enter system
starts the stateful version, a microkernel and distro that load in the visitor's browser and run the same tree that
produced the CV.

## Purpose

Topsinoty presents a CV that stands on its own, and lets anyone run and change the system that produced it.

## Principles

- **The state is the system.** The session is saved on every change. The page is drawn from it and holds no state of
  its own. Once a visitor chooses Enter system, reloading the tab boots back into the system without a click and
  restores the same windows in the same places, each terminal with its transcript and working folder, until the
  visitor chooses Exit. This is the reload test, and saved files alone do not pass it. A new tab or browser opens on the CV, and Enter system
  resumes the saved session. A secret is the one exception: it lives only in memory.
- **The CV comes first.** The CV is complete without the system, and the system never covers it while loading. No
  system code downloads until the visitor chooses Enter system. The system may take visible time to load; the static
  version is the fast path.
- **It is a real system.** The stateful version runs only code from its own tree or installation, and its parts meet
  only through interfaces. It boots like one: the host loads the kernel, the bootloader hands it the seeds as GRUB
  does (B03), and the init carries out the plan (S16).
- **Each part has one owner.** The owner of a file is its folder, and each service by the one module that serves it (Q07).
  Ownership is decided by design, never by omission.
- **One drawer.** Only Display writes to the page (D02). Every other part hands it state.
- **One journal.** Every part writes to the Journal service (S10). No part keeps its own log.
- **The system catches itself.** Each program runs in its own domain (P06), so no program can freeze or crash the tab. A
  program that stops answering is stopped, cleaned up and reported by the Supervisor (S09). Recovery always stays
  usable.
- **Client-based.** All system logic runs in the visitor's browser. Hosting only serves files.
- **Show real state.** Everything shown is running or was measured. An unknown value is labelled unknown, and a
  feature that does not exist is not shown.
- **Same input, same output.** The same tree, pinned tools and options produce identical files in CI and in a
  browser.
- **Only what is needed.** A module, setting, guard or interface exists only because something uses it. Where a
  maintained library already does the job, it is used instead of new code.
- **Unix where it helps.** One file tree, named places, plain-text settings and small commands, with no claim to be
  POSIX.
- **Plain words.** Files, folders and windows. Every word the docs use is defined once, in [`ontology.ttl`](ontology.ttl)
  or in the [rules](rules/index.md).
- **Each fact has one home,** and no fact is inferred from another. The structure of the code is drawn from the code
  by `pnpm docs`, never written down.
- **No secrets in public.** Tokens, secrets and unapproved personal data stay out of repositories, logs and published
  files.

## Trust

- **The client is free.** A visitor may change, replace or break anything in their own copy. Inside the tab, the
  system does not defend itself against its own client ([Code conventions](conventions.md#code)).
- **Publishing happens only through review and CI** on the repository. Nothing in the client can publish.
- **There is no trusted part.** Everything runs in the visitor's browser and has no access to a server, so no module
  is trusted over another and nothing checks where a module came from. A pin names a contract exactly; it is identity,
  not trust (C04).
- **The visitor's Allow is the only consent.** An installed module gets no right until the visitor allows what its
  manifest asks for (S14), and then exactly that. The plan is the same consent for the seeds that ship.
- **Boundaries inside the tab exist for authority and recovery,** not secrecy. A grant allows what it names, and a
  domain contains what crashes.
- **Secrets stay in memory.** A token the visitor provides is held by one service process and handed out only in
  answer to a call. It is never saved and is gone after a reload. Identity has no contract yet; these rules define its place.

## See also

- [Architecture](architecture.md)
- [Home](index.md)
