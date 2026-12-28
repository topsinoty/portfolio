---
type: reference
---

# Examples

`journal/ts/journal.ts` is the Journal service written in TypeScript. The build makes a component of it with
componentize-js and packs it with the manifest of `modules/journal`, so both builds declare the same imports, exports,
needs and limits. The loader admits both, and the platform tests run the same boot case on each (F03).
