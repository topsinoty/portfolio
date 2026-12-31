---
type: reference
---

# Foundation rules

These rules cover the portable core: Platform, Boot and Kernel. The Process contract belongs to the kernel. A
deployment can satisfy the core without a desktop, package manager, storage, filesystem, network or saved session.

MUST and MUST NOT are binding. MAY identifies a permitted choice. A rule applies whole, with its definitions and
outcome tables, and passing one example does not waive the rest. Smithy files define signatures, and these pages define
observable behaviour. A conflict between them blocks release until corrected.

| Core piece | Definition                                                                      | Exclusive responsibility                                                                                      |
| ---------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Platform   | An environment that supplies mechanisms for execution and access to facilities. | Enforce domain separation, dispatch, interruption, clocks and physical access.                                |
| Boot       | The procedure that hands one epoch's seeds to the kernel.                       | Read the profile and the seeds through Network and call Kernel.Initialize once.                               |
| Kernel     | The component that governs interactions among independent computations.         | Stage and spawn modules, decide execution eligibility, enforce grants, route calls and account for resources. |

**System** means one operating environment governed by these three responsibilities. A **component** is a separately specified owner of behavior. An **interface** is the set of operations through which another participant can use that behavior. An **operation** is an interaction with a defined input, result, permitted effects and failures.

A **profile** is a published description of the concrete mechanisms, limits and conventions that realize those guarantees. A **deployment** selects a profile, a kernel, the seeds and the init with its arguments. Everything runs in the visitor's browser, and the visitor may change any of it, so no part is trusted over another. A **privilege** is what the kernel lets a holder do beyond its own domain. A process holds only the needs its module was staged with: the manifest's for a seed, which the plan consents to, and what the visitor allowed for an installed module. An **authority policy** is the set of decisions a service makes about its own callers (S04).

## Responsibility boundaries

| Caller                  | Interface                                  | Permitted purpose                              |
| ----------------------- | ------------------------------------------ | ---------------------------------------------- |
| Host                    | The bootloader's Program.Run, with Network | Start an epoch                                 |
| Platform                | Kernel Run, Deliver and Halt               | Run threads, pass on input and end the epoch   |
| Bootloader              | Kernel Initialize                          | Hand the seeds and the init over, once         |
| Kernel                  | Platform                                   | Prepare, dispatch and discard isolated domains |
| Holder of Kernel Stage  | Kernel                                     | Stage what the plan or the visitor consents to |
| Holder of Process Spawn | Process                                    | Start staged modules as its children           |
| Any process             | Process and declared imports               | Use granted operations only                    |

A caller category is a ceiling. It does not itself confer any right. The component that owns a rule remains responsible when work is delegated.

| ID  | Binding rule                                                                                                                                                             | Acceptance check                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| F01 | Every behavior MUST have one authoritative owner. Every cross-component interaction MUST use a declared contract.                                                        | Trace startup and one application call. Each boundary has a named contract and one owner for each decision.           |
| F02 | The core MUST boot with one seed, the init, and MUST NOT depend on any optional service.                                                                                 | Start with only an init that serves nothing and returns. The epoch runs it, Run returns CLOSED and Halt ends cleanly. |
| F03 | Implementation language, programming paradigm, build system, source layout and generator identity MUST NOT affect admission.                                             | Supply equivalent artifacts built by different tools. Keep profile and grants equivalent. Run the same cases.         |
| F04 | Foundation code MUST NOT select an application, command, package name or source path as a required system behavior.                                                      | Replace a provider with a differently named compatible module through the plan alone.                                 |
| F05 | Every privilege MUST be listed with its holder and means of enforcement. A path to a facility, a right or dispatch that does not pass the kernel MUST block conformance. | Review every entry to raw facilities, staging, grants and dispatch. Attempt the same access from an ordinary module.  |
| F06 | The profile MUST fix every choice left to deployment before execution. An unmet mandatory guarantee MUST fail closed.                                                    | Remove interruption support from an otherwise valid profile. Start fails with UNSUPPORTED before ordinary execution.  |

## Failure vocabulary

A **rejection** is refusal before the requested effect. An **interruption** ends accepted work. A **business error** is a declared outcome of a particular service. **Commit** is the point at which a change becomes observable as complete. **Atomic** means observers see either the complete previous state or the complete successor.

| Result                | Meaning                                                                       |
| --------------------- | ----------------------------------------------------------------------------- |
| Rejected.INVALID      | Malformed input, invalid contents, undeclared operation or signature mismatch |
| Rejected.DENIED       | Missing authority                                                             |
| Rejected.MISSING      | No matching permitted resource, dependency or role                            |
| Rejected.CONFLICT     | Ambiguous choice, cycle or illegal transition                                 |
| Rejected.UNSUPPORTED  | Unsupported profile, representation or guarantee                              |
| Rejected.EXHAUSTED    | Hard capacity or quota exceeded                                               |
| Rejected.BUSY         | Temporary contention or full admission queue                                  |
| Rejected.CLOSED       | Expired identity or withdrawn route before dispatch                           |
| Rejected.TIMEOUT      | Deadline reached before execution                                             |
| Interrupted.CANCELLED | Accepted work cancelled with no committed effect                              |
| Interrupted.FAILED    | Accepted work failed with a known disposition                                 |
| Interrupted.UNKNOWN   | Completion or external effects cannot be confirmed                            |

| ID  | Binding rule                                                                                                                                                              | Acceptance check                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| F07 | Check public shape, caller authority, then protected state and capacity. Failure MUST NOT reveal a protected target's existence to an unauthorized caller.                | Compare a well-formed unauthorized request for an existing target with one for an absent target. Both return DENIED. |
| F08 | Each call MUST have one terminal outcome. A known committed result wins over subsequent loss. An uncertain effect MUST return UNKNOWN and MUST NOT be retried implicitly. | Drop a response after dispatch while hiding its commit status. Observe UNKNOWN and a single invocation.              |

Each operation's documentation names the reasons it adds. Any call can also end with one that its route gives:

| Result              | The route gives it when                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| Rejected.INVALID    | An argument breaks its declared type                                                                   |
| Rejected.DENIED     | The caller holds no grant for the operation                                                            |
| Rejected.MISSING    | No live process serves the service, or its provider ended (Q07)                                        |
| Rejected.CONFLICT   | Several live processes serve the service (Q07)                                                         |
| Rejected.EXHAUSTED  | The arguments exceed the payload limit, or no thread is left to serve the call                         |
| Rejected.BUSY       | The provider's queue, the caller's limit of outstanding calls or the epoch's capacity for them is full |
| Rejected.CLOSED     | The route or its provider ended before the call was delivered                                          |
| Interrupted.UNKNOWN | The provider ended after the call was delivered                                                        |

After UNKNOWN, a caller may repeat an operation that its contract marks read-only or idempotent. It repeats any other only
after it has checked what the first call did (F08).

## How to apply the rules

For every change identify the owning component, affected operation and applicable rule IDs. Run each associated acceptance check using the exact candidate build and declared profile. Record the observed results, including the absence of forbidden effects. Review both control flow and results when an external observation cannot establish an isolation property.

The mandatory claim is the full portable core. The [contract reference](../contracts.md) is drawn from the Smithy files. A failure in a required dependency blocks the claim that relies on it.
