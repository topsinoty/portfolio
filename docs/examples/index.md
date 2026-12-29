---
type: reference
---

# Examples

| Example      | What it is                                                                             | Shows                                                                          |
| ------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `notes/go`   | A window that keeps what is typed in it, in Go                                         | The whole code of an app. [Write an app](../runbooks/write-an-app.md) uses it. |
| `notes/ts`   | The same app in TypeScript                                                             | That the language makes no difference (F03)                                    |
| `tally`      | A service in TypeScript, a command in Go that calls it, and the contract the two share | An app that brings a contract the system does not know (C04)                   |
| `journal/ts` | The Journal service in TypeScript, with the same manifest as the released one          | That a system service can be replaced by one in another language (F03)         |

`notes` and `tally` hold only what a person writes. The browser tests make each of them in an empty folder with
`tools/topsi`, install it from a link and use it. The build packs `journal/ts`, and the service and platform tests run the same Journal cases on it
and on the released one.
