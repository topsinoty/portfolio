# Operating system · Normative core specification 0.4.0

**Status** Implementation baseline. This release supersedes 0.3.0. No earlier implementation, ABI or file format has privileged status.

**Scope** Platform, Boot, Kernel and Loader. The Process interface belongs to the kernel. A deployment can satisfy the core without a desktop, package manager, storage, filesystem, network or persistent session.

**Reading rule** MUST and MUST NOT are binding. MAY identifies a permitted choice. Each numbered rule has an acceptance check. Its entire rule, including the accompanying definitions and outcome tables, applies. Passing a single example cannot waive the rest of the rule. The Smithy 2.0 files under core/ define signatures. This document defines observable behavior. A conflict blocks release until corrected.

## 1. Foundation

| Core piece | Definition                                                                            | Exclusive responsibility                                                                          |
| ---------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Platform   | An environment that supplies mechanisms for execution and access to facilities.       | Enforce domain separation, dispatch, interruption, clocks and physical access.                    |
| Boot       | The procedure that establishes one operational system epoch.                          | Verify initial conditions, order startup and coordinate shutdown.                                 |
| Kernel     | The component that governs interactions among independent computations.               | Decide execution eligibility, enforce authority, mediate communication and account for resources. |
| Loader     | The component that turns verified module artifacts into linked, executable instances. | Inspect, stage, resolve, activate, publish, replace and withdraw instances.                       |

**System** means one operating environment governed by these four responsibilities. A **component** is a separately specified owner of behavior. An **interface** is the set of operations through which another participant can use that behavior. An **operation** is an interaction with a defined input, result, permitted effects and failures.

**Policy** is a set of decisions permitted within core guarantees. A **profile** is a published description of the concrete mechanisms, limits and conventions that realize those guarantees. A **deployment** selects a profile, trusted inputs, policies and providers. The **trusted base** comprises all code and configuration whose failure could bypass a core guarantee. Every other participant is untrusted by default.

### Responsibility boundaries

| Caller                                          | Interface                    | Permitted purpose                                                       |
| ----------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------- |
| Deployment owner                                | Boot                         | Start and shut down the selected epoch                                  |
| Boot controller                                 | Platform, Kernel, Loader     | Verify facilities, initialize, stage seeds, require roles and unwind    |
| Kernel                                          | Platform                     | Prepare, dispatch, interrupt and discard isolated domains               |
| Loader                                          | Kernel and Process           | Establish approved grants through policy, reserve, spawn, link and stop |
| Authorized decision maker                       | Kernel                       | Grant or revoke bounded rights                                          |
| Authorized computation                          | Process and declared imports | Use permitted operations only in its scope                              |
| Authorized operator or ordinary package service | Loader                       | Manage artifacts and instances within delegated authority               |

A caller category is a ceiling. It does not itself confer any right. The component that owns a rule remains responsible when work is delegated.

| ID  | Binding rule                                                                                                                     | Acceptance check                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| F01 | Every behavior MUST have one authoritative owner. Every cross-component interaction MUST use a declared contract.                | Trace startup and one application call. Each boundary has a named contract and one owner for each decision.          |
| F02 | The core MUST boot with both the seed list and the required role list empty. It MUST NOT depend on any optional service.         | Start with no services, inspect readiness and shut down cleanly.                                                     |
| F03 | Implementation language, programming paradigm, build system, source layout and generator identity MUST NOT affect admission.     | Supply equivalent artifacts built by different tools. Keep profile and grants equivalent. Run the same cases.        |
| F04 | Foundation code MUST NOT select an application, command, package name or source path as a required system behavior.              | Replace a provider with a differently named compatible package through deployment selection alone.                   |
| F05 | The trusted base MUST be listed with each privilege, owner and means of enforcement. A privileged bypass MUST block conformance. | Review every entry to raw facilities, grant authority and dispatch. Attempt the same access from an ordinary module. |
| F06 | The profile MUST fix every choice left to deployment before execution. An unmet mandatory guarantee MUST fail closed.            | Remove interruption support from an otherwise valid profile. Start fails with UNSUPPORTED before ordinary execution. |

### Failure vocabulary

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

### How to apply this specification

For every change identify the owning component, affected operation and applicable rule IDs. Run each associated acceptance check using the exact candidate build and declared profile. Record the observed results, including the absence of forbidden effects. Review both control flow and results when an external observation cannot establish an isolation property.

The mandatory claim is the full portable core. The annexed interface reference is derived from the model. Optional service rules and environment-specific product rules are published separately. A failure in a required dependency blocks the claim that relies on it.
