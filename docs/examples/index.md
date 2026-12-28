---
type: reference
---

# Examples

`journal/ts/journal.ts` is the Journal service written in TypeScript. `modules/system` serves Journal in Go together
with Supervisor; the twin declares only Journal, in `journal/ts/manifest.toml`. The build makes a component of it with
componentize-js against that manifest's world and packs it with that manifest. The loader admits both, and the service
and platform tests run the same Journal cases on each (F03).
