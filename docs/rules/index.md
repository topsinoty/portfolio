---
type: reference
---

# Rules

What the system must do. Each rule has an ID, what it requires and how it is accepted. Tests carry the IDs of the rules
they check, and docs cite an ID instead of repeating the rule.

| Page                                        | Rules                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Foundation](foundation.md)                 | F: ownership, privileges and failures                                                |
| [Contracts and modules](contracts.md)       | C: contracts. M: manifests and artifacts                                             |
| [Platform](platform.md)                     | P: domains, dispatch, clocks and facilities                                          |
| [Boot](boot.md)                             | B: handing the seeds to the kernel                                                   |
| [Kernel](kernel.md)                         | K: execution, staging and spawning. I: isolation. Q: calls and routing. R: resources |
| [Services](services.md)                     | S: what each service owes its callers                                                |
| [Deployment, desktop and CV](deployment.md) | D: the desktop. U: the static CV                                                     |
| [Conformance](conformance.md)               | V: evidence and review                                                               |

## Contracts

A contract is a Smithy file, and it lives beside the code of the module that implements it. A repository that uses a
contract of another module holds a copy of it, and the build refuses two texts of one version (C07). Two cases differ:

- A contract that any module may implement lives with the module that gives it meaning. `Kernel`, `Process` and
  `Program` are in `topsi-kernel`, because the kernel serves the first two and calls Program as main, and the plan can
  name another kernel that serves the same contracts.
- A type that several contracts use is in the namespace `os.types`, in `topsi-lib/contracts/types.smithy`, or in
  `os/boot/host/types.smithy` for what the page draws. Any other type is in the file of the one contract that uses it.

[Contracts](../contracts.md) lists every operation.

## Change a rule or a contract

1. Change the rule here, or the Smithy file of the contract, before any code.
2. Give a changed contract a new version. `scripts/contracts/pins.json` records the pin of every version, and
   `scripts/contracts/contracts.py` refuses a version whose contents changed (C07).
3. Add or update a failing test that names the rule, then change the code.
4. Never reuse the ID of a removed rule (V03).

## Check the evidence

`pnpm evidence` files each test outcome under the rules its name carries and lists every rule without passing evidence.
A complete report proves only that each rule has evidence. A person still reviews whether the evidence is good enough.

## See also

- [Architecture](../architecture.md)
- [Testing](../testing.md)
