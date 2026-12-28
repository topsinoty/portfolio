---
type: reference
---

# Examples

`journal/ts/journal.ts` is the Journal service written in TypeScript. The build makes a component of it with
componentize-js and packs it with `journal/ts/manifest.toml`, which declares the same imports, exports, needs and
limits as `modules/journal`. The loader admits both, and the service and platform tests run the same Journal cases on
each (F03).
