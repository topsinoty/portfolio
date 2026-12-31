---
type: reference
---

# Examples

| Example           | What it is                                                                      | Shows                                                                                   |
| ----------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `counter-window`  | A window that adds the numbers entered in it, in Go and in TypeScript           | The whole code of an application. [Write an app](../runbooks/write-an-app.md) makes it. |
| `counter-service` | A counter service, a `count` command that calls it, and the contract they share | An app that brings a contract the system does not know (C04), and a command             |
| `journal/ts`      | The Journal service in TypeScript, with the same manifest as the released one   | That a system service can be replaced by one in another language (F03)                  |

`counter-window` and `counter-service` hold only what a person writes, with a `README.md` that makes each from an
empty folder with `oscli`. The browser tests do the same, install them from a link and use them. The build packs
`journal/ts`, and the service and platform tests run the same Journal cases on it and on the released one.
