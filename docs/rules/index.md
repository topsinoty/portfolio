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
| [Conformance](conformance.md)               | V: tests and review                                                                  |

## Contracts

A contract is a Smithy file in the `contracts/` of the module that owns it, which publishes every version of it. A
module that uses a contract of another fetches it with `oscli sync`, and `oscli` refuses two texts of one version (C07).
Two cases differ:

- A contract that any module may implement lives with the module that gives it meaning. `Kernel` and `Process` are in
  `topsi-kernel`, and the plan can name another kernel that serves them. `Program`, which every program serves as
  main, is the host's, in `os/boot/contracts` with the host's other contracts.
- A type that several contracts use is in the namespace `os.types`, in `os/boot/contracts/types.smithy`, which the
  system serves beside its profile. Any other type is in the file of the one contract that uses it.

[Contracts](../contracts.md) lists every operation.

## Change a rule or a contract

1. Change the rule here, or the Smithy file of the contract, before any code.
2. Give a changed contract a new version. Its owner's published remote records the pin of every version, and
   `oscli publish` refuses a version whose contents changed (C07). The host's is `os/boot/site/contracts`, kept in Git.
3. Add or update a failing test that names the rule, then change the code.
4. Never reuse the ID of a removed rule (V03).

## See also

- [Architecture](../architecture.md)
- [Testing](../testing.md)
