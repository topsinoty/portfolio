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

## 2. Contracts and modules

| Term               | Definition                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| Contract           | A versioned declaration of typed operations, constraints, errors and behavioral guarantees.           |
| Contract reference | The exact triple of qualified service ID, version and content pin.                                    |
| Pin                | A profile-defined integrity identifier for a specific immutable sequence of bytes.                    |
| Bundle             | A portable release containing service identity, version, closed Smithy JSON AST and behavioral text.  |
| Module             | An independently loadable unit of functionality.                                                      |
| Image              | The executable content of a module under one execution profile.                                       |
| Manifest           | A declaration of module identity, image, imports, exports, needs and limits.                          |
| Artifact           | The finished representation of a manifest, image and referenced bundles.                              |
| Module ID          | Verified identity of the complete manifest, which binds the image and all contract pins.              |
| Instance           | One activation of a module with fresh runtime identity and authority.                                 |
| Package            | An artifact under an installation policy.                                                             |
| Installation       | Retention of an artifact for later use.                                                               |
| Program            | A module exposing an invocable command entry.                                                         |
| Application        | A program or service delivering user-facing functionality.                                            |
| Driver             | A module translating a typed interface into operations on an assigned facility.                       |
| Service            | Functionality offered under one contract.                                                             |
| Export             | A declared service implemented by an image.                                                           |
| Import             | A required or optional service dependency identified by a local alias and contract reference.         |
| Provider           | A live instance that supplies a service.                                                              |
| Consumer           | A participant using an imported service.                                                              |
| Role               | The service contract requested in a scope.                                                            |
| Scope              | The resolution boundary in which a role has at most one published provider.                           |
| Binding            | An authorized association of one consumer alias with one exact provider generation.                   |
| ABI                | The execution profile's rules for representing, calling and returning typed values across a boundary. |

### Contract authority

| ID  | Binding rule                                                                                                                                                                                                   | Acceptance check                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| C01 | Smithy 2.0 MUST be the sole public signature authority. Every public operation MUST define inputs, outputs, errors, semantics, units where relevant, effects and retry rules before implementation acceptance. | Compare the published model, documentation and exported signatures. Fail on any omitted parameter or conflicting declaration.           |
| C02 | Imports MUST expose typed operations. Implementations MUST NOT require callers to implement generic message switches, tickets, replay loops or serialized argument strings for typed calls.                    | Invoke a typed read that suspends and resumes. The consumer sees the declared record or error without transport state.                  |
| C03 | Only declared exports MAY be invoked externally. Missing handlers, extra callable surface or changed signatures MUST prevent loading.                                                                          | Add a private helper. It remains unreachable. Omit a declared implementation or export an extra symbol publicly and load fails INVALID. |
| C04 | Each release MUST have one immutable pin per service/version. A trusted release reference MUST be obtained independently of the artifact claiming it.                                                          | Substitute a new bundle with the same name and version and a self-supplied pin. Admission fails.                                        |
| C05 | A developer MUST be able to obtain the exact bundle without running a provider. The model MUST include all referenced non-prelude shapes and inherited errors.                                                 | Verify an offline release, traverse its references and validate its AST with no provider installed.                                     |
| C06 | The loader MUST match all three reference fields. Alternate representations MUST preserve values, constraints, ownership, errors and operation identity.                                                       | Change one field at a time. No silent substitution. An unrepresentable type returns UNSUPPORTED.                                        |
| C07 | A public change MUST receive a fresh version and compatibility review. Never reuse a released pin for changed bytes.                                                                                           | Diff against the previous release, review changed effects separately and rerun the previous cases for any compatibility claim.          |

### Artifact boundary

Identity covers the original manifest bytes under the selected profile. Human-readable names and versions are labels. A module ID cannot serve as authority. An import names the desired role, never its implementation. A zero-import computation is valid.

| ID  | Binding rule                                                                                                                                                                      | Acceptance check                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| M01 | The manifest MUST bind one supported profile, image pin, unique import aliases, distinct exports, distinct target/action needs and positive resource limits.                      | Test duplicate aliases, repeated needs, invalid pins and zero limits. Each fails INVALID.                                       |
| M02 | Each artifact MUST contain exactly its verified image, manifest and one bundle per distinct referenced triple, including optional imports.                                        | Submit a missing, duplicate, altered or unrelated bundle. No staging, execution or new rights.                                  |
| M03 | The OS MUST accept artifact bytes independently of where they originated. Core admission MUST NOT fetch a package, inspect source or invoke a compiler.                           | Disable network and storage, deny tool execution and load a valid in-memory artifact.                                           |
| M04 | A module MUST be permitted to export a pure function without any universal lifecycle, persistence or watchdog method. A program and a driver MUST follow the same admission path. | Load a stateless two-operation service, a command and a driver through Loader.Load.                                             |
| M05 | Acquisition, installation, staging and activation MUST remain independently observable. A successful earlier step MUST NOT imply a later step.                                    | Install an artifact while its provider is missing. Confirm no process or authority. Require its activation and observe MISSING. |

### Required identity conventions

An **identifier** is a nonempty opaque value that names exactly one entity within its declared scope and lifetime. A **generation** is the interval for which a particular instance serves a role. A **handle** is a local reference whose interpretation depends on the caller and epoch. Neither equality of labels nor a copied handle establishes access. A **signature** describes the types of arguments, results and errors for one operation. An **alias** names an import inside a single module.

Names and pins use exact comparison. Implementations preserve the original bytes of a published release. A list's order is significant. The order of structure members is immaterial. Absence of an optional member is distinct from any present value. A field without a declared default has no implicit default. Service-level errors apply to every operation. A missing input or output denotes the Smithy Unit shape.

The trusted profile declares a closed set of target namespaces and actions. Manifest imports identify possible calls, exports identify possible provisions and needs identify the corresponding permitted target/action requests. Policy maps an alias or facility to a concrete target. Only explicitly granted operations may execute. The effective resource ceiling is the smaller of the manifest request and authorized limit. Reject admission if a required minimum cannot be met. No package acquires new authority by editing its manifest.

## 3. Platform

A **facility** is a mechanism made available by the environment. A **resource** is a finite or protected means of performing work. A **domain** is the platform-enforced boundary for one process. A **continuation** is the private state needed to resume interrupted execution. A **clock** measures elapsed time. A **tick** is one unit of that clock. A **deadline** is the first tick at which a waiting operation expires. An **event** is an observable occurrence that may change execution eligibility.

**Lifecycle** Uninitialized → probed → available → releasing → released. Loss of a required facility places the affected domain in a failed state until recovery or disposal.

| ID  | Binding rule                                                                                                                                                                           | Acceptance check                                                                                                                            |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 | Probe MUST report supported profiles, facilities and positive limits before ordinary code runs. Select the bounds for the requested profile.                                           | Compare Probe with the deployment declaration. Reject missing or weaker advertised guarantees.                                              |
| P02 | Now MUST be nondecreasing within an epoch. Deadlines expire at equality. Overflow MUST be rejected before scheduling a wait.                                                           | Supply equal, advancing and out-of-range ticks. Observe no early completion, wraparound or duplicate expiration.                            |
| P03 | Prepare MUST create a private stopped domain. No image instruction, constructor or initializer may run before admission and grants.                                                    | Provide an image with an observable initializer. Verify silence through inspection, staging and preparation.                                |
| P04 | Dispatch MUST execute only an eligible thread and return YIELD, TRAP, EXPIRED, EXIT or FAULT. Only EXIT carries an exit code.                                                          | Exercise all five causes. Check the returned shape and reject an over-budget continuation.                                                  |
| P05 | Interrupt MUST recover control of an uncooperative computation within interruptTicks. Suspension MUST preserve the continuation.                                                       | Run an infinite loop alongside a peer. Interrupt within the declared bound and verify peer progress. Separately resume a suspended counter. |
| P06 | Discard MUST stop execution, invalidate facility access and prevent disclosure of prior private contents through reuse.                                                                | Release a marked allocation, reuse capacity in another domain and test both stale access and residual contents.                             |
| P07 | Host adapters MUST implement only declared mechanisms. Package selection, grant decisions, process cleanup policy and application behavior MUST have no duplicate host implementation. | Review dependency boundaries and run the same policy cases against a substitute adapter.                                                    |
| P08 | Resource loss MUST invalidate affected access and wake blocked callers within the declared transition bound.                                                                           | Disconnect a facility before and after submission. Observe CLOSED or UNKNOWN according to confirmed effects.                                |
| P09 | Access MUST serve only the kernel, and only for a call from a process linked to the facility and granted the operation. Trust policy MUST name the roles that may use each facility.   | Link an application that is not the role to a facility. Observe DENIED and no facility effect. Call through the role. Observe the effect.   |

A conforming profile specifies the trusted boundary, calling convention, image and artifact encodings, pin method, ABI, clock units, behavior during suspension, scheduling progress guarantee, finite queue and memory bounds, interruption and transition limits, ordering and facility protocols. Bounds.limits is a per-process ceiling. The deployment separately declares aggregate capacity. A profile can narrow supported features without weakening the isolation rules.

A facility is offered as a contract, listed by Probe. Policy maps it to the role allowed to use it, and the kernel forwards that role's calls through Access. Access is the only way any code reaches a facility, and Discard ends the domain's access. A **trap** carries one invocation. The kernel reads it with Receive, routes it and returns its outcome with Transfer before the next Dispatch of that thread. A new thread receives its entry and encoded arguments through Transfer before its first Dispatch, and its encoded result is read with Receive after EXIT. The profile declares the payload encoding.

A **tick frequency** is the number of clock ticks per second. A dispatch budget is measured in ticks. Memory and payload limits are measured in bytes. Outstanding calls count accepted but unresolved invocations per process in each direction. All clocks used for a single deadline share the same epoch. A **trap** is a controlled return from a computation to its execution supervisor. A **fault** is an execution failure that prevents ordinary continuation.

## 4. Boot

**Boot** is the procedure. The **bootloader** is its initial controller. A **plan** is trusted input declaring the profile, policy, seed bytes, required roles and explicit resolution choices. The deployment hands it to Start together with the contents of the profile, the policy, the contract catalog and its bundles, so none of them is part of the bootloader. A **seed** is an artifact supplied before ordinary services are available. An **epoch** is one startup attempt and its resulting period of operation. **Readiness** is the ability to accept the declared operations. **Handoff** transfers normal control after readiness. **Rollback** removes effects owned by an unsuccessful attempt.

The deployment supplies the initial platform, controller, kernel and loader independently of ordinary package acquisition. The controller retains only the shutdown and recovery authority required after handoff. The deployment names the kernel artifact in its plan. The host starts it and connects it to the bootloader, which reaches it only through os.kernel#Kernel and os.process#Process, so a deployment can supply any conforming kernel without changing the bootloader.

| ID  | Binding rule                                                                                                                                                                                                                                                                                                                                                                                                | Acceptance check                                                                                                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B01 | Only the deployment authority MAY start an epoch. Allocate a fresh ID. A simultaneous Start MUST return CONFLICT without modifying the live system.                                                                                                                                                                                                                                                         | Race two authorized starts. Exactly one succeeds. Reboot never reuses its epoch.                                                                                                 |
| B02 | Probe and validate the plan before dispatch. Duplicate choices, contradictory policy or a choice that fails to supply its role MUST prevent startup. Start receives the contents of the profile, the policy and the contract catalog, with the bundle of every release. A malformed one, a release without its exact bundle, or a profile or policy whose ID differs from the plan's, MUST prevent startup. | Supply an unrelated artifact for a required role. No ordinary process runs. Repeat with a malformed profile, policy and catalog.                                                 |
| B03 | Kernel.Initialize MUST establish policy, accounting and a protected control path before the loader stages seed bytes. No dependency may rely on its own completed boot.                                                                                                                                                                                                                                     | Trace preparation with no package service. Saturate ordinary traffic and verify control progress.                                                                                |
| B04 | Boot MUST request roles by exact contract. Deployment choices may identify verified modules. Resolve the entire mandatory seed graph before running it.                                                                                                                                                                                                                                                     | With two matching candidates and no selection, fail CONFLICT. With an explicit matching choice, start only that provider.                                                        |
| B05 | Start MUST return success only after every required role has exactly one ready provider. Never expose a partial boot as operational.                                                                                                                                                                                                                                                                        | Delay the last provider. No readiness until its positive result.                                                                                                                 |
| B06 | On failure MUST unwind new instances in reverse dependency order, revoke their grants, release reservations and end the attempt. Unconfirmed cleanup MUST quarantine the affected environment.                                                                                                                                                                                                              | Fail the last initializer. Check resource baselines. Simulate failed cleanup and verify a new boot is denied until trusted reset.                                                |
| B07 | Shutdown MUST reject stale epochs with CLOSED, stop new admissions, drain consumers before providers, terminate remaining work within declared bounds and halt the kernel last.                                                                                                                                                                                                                             | Shut down during a blocked call. No stale route, surviving process or silent replay. Repeat with the old epoch.                                                                  |
| B08 | Deliver MUST accept user input only from the presentation adapter and hand it only to the DisplayManager role provider of the live epoch. It MUST NOT reach OpenDesktop or Finish, and with no live epoch it MUST return CLOSED.                                                                                                                                                                            | Deliver before Start, to OpenDesktop and to an unknown operation. Observe CLOSED, INVALID and no change to the desktop. Deliver a window action and observe one committed frame. |
| B09 | The bootloader MUST use the kernel only through os.kernel#Kernel and os.process#Process. A deployment MUST be able to start with any conforming kernel artifact it names, without rebuilding the bootloader.                                                                                                                                                                                                | Start one plan with two different kernel artifacts. Both reach readiness and the bootloader's bytes are identical in both runs.                                                  |
| B10 | Derive MUST start nothing and grant nothing. It MUST approve a need, or a facility an import names, only for the roles the plan binds that seed to. Start MUST NOT derive a policy: it uses only the one it receives.                                                                                                                                                                                       | Derive from the shipped seeds while an epoch runs. The live system is unchanged. A role another seed is chosen for gains nothing. Start with an empty policy grants nothing.     |

**Lifecycle** Idle → validating → initializing → resolving → activating → operational → draining → halted. A failed transition enters rollback. Only verified cleanup returns the controller to idle. A new Start creates a new epoch.

## 5. Kernel

### 5.1 Execution

A **computation** is work progressing under an execution context. A **process** is a resource ownership and isolation boundary. A **thread** is an independently schedulable execution context belonging to exactly one process. A **scheduler** selects an eligible thread. A **budget** bounds its use of a resource. **Preemption** recovers control without voluntary yield. **Suspension** prevents scheduling while preserving continuation. **Waiting** prevents progress until a condition resolves. **Termination** ends one execution identity permanently. **Reclamation** returns its remaining resources.

Only the platform calls Boot.Run, and only the bootloader calls Kernel.Run. Each hands on control for a budget of ticks, and the result says whether work is left. The kernel answers ordinary calls to os.process#Process and os.kernel#Kernel itself, and hands calls to the loader and to the Program role to the bootloader through Receive. Scheduling policy stays in the kernel. A provider learns who called it through Origin, which the kernel stamps when it accepts the call, so origin and time cannot be forged. The kernel owns os.process#Process. Every participant uses the same process vocabulary. A target ID resolves unambiguously to either a thread or a process within its epoch. A process is ACTIVE, SUSPENDED or TERMINATED. The following thread transitions define the state returned by Inspect.

| Occurrence                                   | Result                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------- |
| Spawn or ForkThread                          | SUSPENDED until initial release                                                 |
| Resume                                       | READY if no other suspension or unresolved wait, otherwise SUSPENDED or WAITING |
| Dispatch                                     | READY → RUNNING                                                                 |
| Yield or budget expiry                       | RUNNING → READY unless blocked                                                  |
| Blocking operation                           | RUNNING → WAITING                                                               |
| Satisfied, cancelled or expired wait         | READY unless suspended. Preserve the completion until consumed.                 |
| Suspend                                      | Any live state → SUSPENDED. Retain the underlying wait.                         |
| Thread exit, process kill or unhandled fault | TERMINATED for the affected threads. No outgoing transition.                    |

| ID  | Binding rule                                                                                                                                                                          | Acceptance check                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K01 | Spawn MUST require an authorized controller and staged module. Create a fresh process, domain and suspended initial thread. IDs MUST NOT be reused in an epoch.                       | Spawn twice, compare identities and verify neither executes early.                                                                                                |
| K02 | Every live thread MUST have one owner. ForkThread MUST obey the owner's limit including its initial thread. It cannot grant access beyond the process.                                | Exhaust the thread quota. No extra thread exists and the previous threads still run.                                                                              |
| K03 | The scheduler MUST exclude suspended, waiting and terminated threads, prevent parallel dispatch of one thread and meet its declared progress guarantee.                               | Exercise yield, repeated preemption and a continuously ready peer under load.                                                                                     |
| K04 | Process and thread suspensions MUST be independent and idempotent. First process resume releases the startup gate. Explicit child suspension survives parent resume.                  | Suspend a waiting child independently, suspend its parent, complete the wait and resume the parent. Child runs only after its own resume and consumes one result. |
| K05 | Wait MUST report one retained process outcome to each authorized waiter. EXITED carries the final thread code. KILLED and FAULTED omit code. Waiting on oneself MUST return CONFLICT. | Exercise all outcomes and wait again after reclamation. Results remain identical through epoch end.                                                               |
| K06 | Final thread exit, forced kill and unhandled fault MUST stop the affected process, invalidate bindings and reclaim allocations. Preserve only authorized terminal observations.       | Fault a provider with open callers. Confirm all its threads stop, unaffected peers progress and its resources can be reused.                                      |
| K07 | Only live targets MAY be resumed. A terminated target MUST yield CLOSED. A restart MUST receive new identity.                                                                         | Attempt Resume after Kill. Confirm no old continuation executes and no old handle reaches the replacement.                                                        |

### 5.2 Isolation

**Authority** is the set of actions a participant may perform on particular targets. A **need** is a requested target/action pair. A **right** identifies the process, target and action. A **grant** is an enforceable authorization for a right in the current epoch. **Revocation** withdraws that authority. **Delegation** is the authorized assignment of a subset of rights to another principal. A **principal** is the authenticated participant on whose behalf work is requested. A **reference** names something without conveying authority by itself.

| ID  | Binding rule                                                                                                                                                                                     | Acceptance check                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| I01 | Every ordinary process MUST start with empty authority. Effective rights MUST be bounded by declarations, policy and current grants. No ambient file, device, network or administrative access.  | Start a module declaring a device but lacking approval. Try access before and after explicit grant.                              |
| I02 | The execution boundary MUST authenticate the caller. A request body, handle value, imported alias, module name or copied process ID MUST NOT override identity.                                  | Forge another process's subject in a well-formed request. No action on its behalf occurs.                                        |
| I03 | Kernel.Grant MUST accept only designated decision makers acting within their delegated scope. A module MUST NOT authorize itself or elevate a weaker grant.                                      | Attempt self-grant, wider actions and cross-scope approval. Deny all three without creating records.                             |
| I04 | Before exposure, the kernel MUST verify consumer, provider, target, operation, scope and epoch. Check authority on every invocation, including previously resolved imports.                      | Bind one operation. Attempt a sibling operation and use of the same handle from another scope. Both fail.                        |
| I05 | Revoke MUST invalidate all access relying on that grant before it returns. Calls admitted earlier cannot start new protected effects using revoked authority.                                    | Revoke during a queued call and a delivered call. No post-revocation effect begins. Previously committed work is not replayed.   |
| I06 | Private memory and mutable state MUST be inaccessible outside their domain except through explicit authorized sharing. Sharing MUST define parties, allowed operations, lifetime and withdrawal. | Attempt cross-domain observation and modification before, during and after a read-only share. Verify no write and no later read. |
| I07 | A restart, replacement or restore MUST NOT inherit authority by matching names. Re-evaluate policy against fresh identities.                                                                     | Reuse the old name after denial or replacement. The previous grant remains unusable.                                             |

### 5.3 Communication

A **message** is information transferred across a boundary. A **channel** is a permitted means of transfer. An **address** designates a destination. **Synchronization** coordinates progress through shared conditions. An **invocation** is one attempt to perform a declared operation. **Admission** accepts the attempt into bounded capacity. **Delivery** hands it to the provider. **Completion** makes one outcome available to the consumer. **Backpressure** limits further submissions when pending work fills available capacity.

| ID  | Binding rule                                                                                                                                                                            | Acceptance check                                                                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Q01 | Only an authorized link MAY carry an import. Link MUST verify the consumer alias and exact service triple. Unlink closes only that alias for that consumer.                             | Link two aliases to a service. Close one and prove the other remains usable when independently authorized.             |
| Q02 | Within an epoch each accepted attempt MUST be delivered at most once. Preserve admission order per binding. Correlate out-of-order results privately.                                   | Issue two calls and reverse their completion order. Each caller receives exactly its own result.                       |
| Q03 | A blocked caller MUST yield scheduling opportunity. Reject submissions above the declared payload limit with EXHAUSTED or a full queue with BUSY before any effect.                     | Fill a provider's queue, submit one more call and observe rejection, bounded memory and continued controller progress. |
| Q04 | A deadline MUST cover waiting and execution. Expiry before admission gives TIMEOUT. Confirmed cancellation after admission gives CANCELLED. No late result may satisfy a later attempt. | Expire queued and running calls, then submit another. The old result never crosses attempts.                           |
| Q05 | Valid modeled errors MUST reach callers intact. Invalid output MUST end the invocation as FAILED and report a provider fault. Transport failures MUST remain distinguishable.           | Compare declared errors with malformed output and provider death. Verify three distinct outcomes.                      |
| Q06 | Withdrawal before delivery MUST prevent handler entry. An invalidated pending binding returns CLOSED. For uncertain effects after delivery apply F08.                                   | Remove a provider while a request is queued and again after dispatch. Confirm CLOSED versus UNKNOWN.                   |

### 5.4 Arbitration

**Capacity** is the available bound on a resource. **Allocation** assigns a quantity to a holder. A **lease** is the live reference to that assignment. **Contention** exists when simultaneous demands conflict. **Exclusivity** prohibits concurrent conflicting holders. **Priority** orders competing claims. **Exhaustion** means a hard limit prevents allocation.

| ID  | Binding rule                                                                                                                               | Acceptance check                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| R01 | Reserve MUST allocate the full requested amount or leave accounting unchanged. Allocation must fit process limits and total capacity.      | Race requests whose sum exceeds capacity. Verify no overcommit and no partial charge on rejection. |
| R02 | Exclusive resources MUST have at most one holder. Conflicting concurrent claims return BUSY. Release of a closed lease MUST return CLOSED. | Race two claims, release the winner twice and confirm capacity is restored once.                   |
| R03 | Each allocation MUST have a holder and release condition. Shared allocations remain live until the last authorized use ends.               | Stop one of two holders. The other retains access. Stop the second and verify full reclamation.    |
| R04 | The kernel MUST reserve enough control capacity for interruption, cleanup and shutdown despite full ordinary quotas.                       | Exhaust memory, threads and pending-call quotas. Kill still completes within the transition bound. |

### Ordering at the boundary

Admission, dispatch, effect commitment, withdrawal and revocation are ordered at the enforcing boundary. A protected effect already committed before revocation remains committed. If an outstanding delivery could have committed an effect and the outcome is unavailable, the caller receives UNKNOWN. A call removed from a queue before dispatch by revocation receives CLOSED. An explicit successful cancellation of accepted work before effects returns CANCELLED. No queued request waits past its deadline.

The transition bound applies separately to startup, activation, orderly drain and cleanup. The interruption bound is interruptTicks. On expiration, stop admitting related work and account for all resources before reporting successful cleanup. A timed-out startup never returns success. A profile identifies external actions that cannot be rolled back. It cannot treat an uncertain external result as a successful rollback.

## 6. Loader

**Inspection** verifies an artifact without retaining it. **Staging** retains verified bytes for an epoch. **Resolution** selects compatible providers. **Activation** creates a ready instance. **Publication** makes a provider discoverable in a scope. **Withdrawal** prevents new calls. **Draining** settles previously admitted work. **Deactivation** stops an instance. **Unloading** releases staged content. **Replacement** changes a published provider without changing the contracted behavior.

### Lifecycle and control flow

1. An authorized caller supplies complete bytes to Inspect or Load. The loader verifies identity and profile support before any ordinary code runs.
2. Activate takes a staged module ID. Require takes a contract role. Both operate in the caller's authorized scope. Choices in a boot plan map roles to verified module IDs.
3. Resolve mandatory imports transitively and choose optional imports only where already available and permitted. Build one dependency order for the attempt.
4. Spawn stopped processes. Establish only approved leases and rights. Link aliases to ready dependencies. Resume providers before consumers. Profile-defined readiness confirms callable exports.
5. Publish the resulting graph atomically. Locate maps a live instance ID to its process for authorized supervision. Functional APIs remain the declared service operations.
6. On withdrawal, drain work and stop consumers before their required providers. Kill controls the process. Deactivate controls the instance. Unload releases the image. An installation record, if any, belongs to its package service.

| ID  | Binding rule                                                                                                                                                                                                      | Acceptance check                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| L01 | Inspect MUST leave no staged state. Repeated Load of the same verified identity MUST reuse the existing stage without executing it.                                                                               | Inspect once, load twice and count staged IDs, processes, grants and calls into the image.                                                           |
| L02 | Require MUST reuse a compatible live selection. Otherwise honor the authorized explicit choice or select the sole eligible candidate. Zero matches give MISSING, forbidden matches DENIED and ambiguity CONFLICT. | Reverse discovery order with two providers. Observe identical rejection. Supply one valid choice and verify selection.                               |
| L03 | Each required role MUST have exactly one published provider in its scope while ready. Optional roles allow zero or one. Missing optional imports MUST remain observable without preventing activation.            | Activate with an absent optional provider. The optional operation fails MISSING while other operations remain usable.                                |
| L04 | Resolve mandatory dependencies before spawning. Cycles MUST return CONFLICT. Shared dependencies MUST be staged and activated once per scope.                                                                     | Try a cycle and a diamond graph. No cycle participant runs. The shared provider starts once.                                                         |
| L05 | Activation MUST follow the ordered procedure above. Repeated activation of a ready module in the same scope returns its existing instance. Conflicting transitions MUST serialize or return BUSY.                 | Race two activations. Confirm one published identity and no duplicate lease.                                                                         |
| L06 | Partial publication MUST be impossible. A failed activation MUST reverse new links, grants, leases and domains in reverse dependency order. Previously ready services remain intact.                              | Fail each preparation point in turn. Compare before and after authority, resource and discovery inventories.                                         |
| L07 | A provider required by a live consumer MUST reject ordinary Deactivate with BUSY. Unload MUST reject live use. No unload may invalidate unrelated consumers.                                                      | Attempt withdrawal with a required consumer. Stop the consumer, drain, deactivate and unload.                                                        |
| L08 | Replace MUST stage privately under fresh rights. Commit equivalent exports, provider identity and eligible bindings together. A failed candidate MUST leave the previous provider usable.                         | Replace under an exclusive lease that precludes overlap. Expect BUSY with no lost binding. Retry with compatible resources and observe one provider. |
| L09 | Previously delivered calls MAY drain on the retired generation only under their original authority. New calls MUST use the successor after cutover.                                                               | Pause an accepted reply, replace, issue a new call and then deliver the first reply. No cross-generation routing.                                    |
| L10 | Unexpected provider death MUST close its routes, suspend dependent work that requires it and report failure to authorized observers. Optional loss MUST NOT suspend unrelated work.                               | Crash a shared provider. Confirm affected mandatory consumers wait or terminate and independent consumers progress.                                  |

## 7. Release decision

**Conformance** means the implementation satisfies every mandatory core rule for its declared profile. A **verification record** identifies the rule, the exact build and profile tested, the observed result and reproducible evidence. A **release** identifies an immutable set of contracts and their behavioral requirements.

| ID  | Binding rule                                                                                                                                                                                                   | Acceptance check                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| V01 | An implementation MUST declare its release, build identity, profile, trusted base and limits. It MUST provide evidence for every core ID, including design review where a trace cannot establish the property. | Verify evidence references against the exact build and profile. Unreviewed claims remain unverified.                             |
| V02 | Tests MUST include valid, malformed, unauthorized, boundary, concurrent, interrupted and cleanup paths where applicable. A positive functional demo alone is insufficient.                                     | Link each negative scenario to a repeatable test or recorded inspection. Reproduce at least one failure injection per component. |
| V03 | Public changes MUST update definitions, Smithy, affected rule checks and release identity together. No silent weakening or reuse of retired requirement IDs.                                                   | Compare the release records. A changed observable behavior with unchanged acceptance criteria blocks publication.                |
| V04 | Missing, skipped, failed or mismatched evidence MUST block a conformance claim. Optional service and product claims require their own checks in addition to the core.                                          | Remove one passing record and rerun the gate. The verdict is incomplete.                                                         |

A modeled error, a documented failure and a verified implementation are separate claims. The executable evidence checker verifies coverage and file integrity. Reviewers remain responsible for deciding whether the evidence actually proves each rule.

### Scope of the release

The portable core comprises F, C, M, P, B, K, I, Q, R, L and V rules. S rules apply when their services are claimed. D rules apply to the client desktop deployment and U rules to the static CV product. The core has no dependency on either deployment. The conformance matrix lists one row per rule and is derived from the normative text.

# Appendix · Core interface reference

Generated from the Smithy model. A question mark marks optional members. An empty structure is shown as {}.

## os.boot#Boot · 0.4.2

Controller retained for orderly shutdown and recovery.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Deliver | operation Id, input Blob | output Blob | Hand one user action from the presentation adapter to the DisplayManager role, as one of its operations and that operation's encoded input, and return the operation's encoded output. |
| Derive | plan Blob, profile Blob, catalog Blob, bundles Artifacts, seeds Artifacts | roles Contracts, choices Choices, policy Blob | Derive what a plan leaves to its seeds: the exact contract of each role, the module of each choice, and the policy that approves what each seed declares for the roles it fills. It changes nothing and is allowed with or without a live epoch. |
| Run | budget Amount | ready Boolean | Advance the live epoch for up to budget ticks. The platform calls it whenever an event may make a thread eligible, and the result says whether work is left. |
| Shutdown | epoch Id | {} | Stop consumers before providers and release the epoch. |
| Start | plan Plan, profile Blob, policy Blob, catalog Blob, bundles Artifacts | epoch Id | Return only after every required role has exactly one ready provider. The deployment supplies the exact bytes of the profile and policy the plan names, of the catalog of trusted contract releases, and of the bundle of every release in it. |

Declared errors — Interrupted, Rejected.

## os.kernel#Kernel · 0.4.2

Privileged mechanisms for isolation, authority, communication and accounting.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Abandon | call Id | {} | Give up a call from Invoke. It is CANCELLED if the provider never received it and UNKNOWN if it did. |
| Answer | call Id, outcome Blob | {} | Complete a call from Receive with an encoded outcome. |
| Forward | call Id, process Id | {} | Pass a call to the Program role on to a fresh process, which ends with the call. |
| Grant | right Right | grant Id | Apply a policy-approved right to the exact subject in this epoch. |
| Halt | epoch Id | {} | Reclaim all remaining kernel state. |
| Initialize | epoch Id, policy Id, capacity Capacity | {} | Establish epoch state, the trusted loader context and the capacity the profile declares. |
| Invoke | provider Id, service Id, operation Id, payload Blob | call Id | Queue one of the bootloader's own calls to a provider process. |
| Link | consumer Id, provider Id, alias Id, contract Contract | {} | Connect an authorized typed import to the matching export. The provider is a process, or one of kernel, loader, platform and programs: the kernel serves the first itself, hands the second and the last to the loader through Receive, and forwards the third to the facility. |
| Receive | {} | asked? Asked | Return the next call that waits for the loader, or nothing. |
| Release | lease Id | {} | Invalidate the lease and restore capacity. |
| Reserve | process Id, resource Id, amount Amount | lease Id | Reserve capacity atomically within the process limit. |
| Retarget | from Id, to Id | {} | Move every link from one provider to its successor. BUSY while the old one holds an exclusive lease. The old one ends once its calls have drained. |
| Revoke | grant Id | {} | Invalidate the grant and dependent bindings before returning. |
| Run | budget Amount | ready Boolean | Dispatch eligible threads for up to budget ticks. It returns early when a call waits for the loader. The bootloader calls it from Boot.Run. |
| Stage | module Id, profile Id, image Blob, limits Limits, needs Needs, roles Ids | {} | Hold a verified image, its limits, needs and roles, so that Process.Spawn can start it. A module staged again replaces the earlier entry. |
| Take | call Id | outcome? Blob | Return the encoded outcome of a finished call from Invoke once, or nothing while it runs. |
| Unlink | consumer Id, alias Id | {} | Close that route and resolve outstanding calls. |

Declared errors — Interrupted, Rejected.

## os.loader#Loader · 0.4.1

Admit executable bytes, resolve roles and manage live bindings.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Activate | module Id | instance Id | Start one module and atomically publish its declared ready exports. |
| Cancel | process Id | {} | Stop a launched program that has not ended. Any other process is MISSING. |
| Deactivate | instance Id | {} | Withdraw, drain and stop when no required users remain. |
| GetRelease | contract Contract | bundle Blob | Return the exact bundle bytes of one trusted release, or MISSING for any other contract. |
| Inspect | artifact Blob | module Id, manifest Manifest | Validate the supplied bytes without retaining or running them. |
| Launch | program Id, arguments Arguments | process Id | Start the program with this manifest name in a fresh process, hand it the arguments through Program Run and return before it ends. The bootloader reports its result once to the DisplayManager role. |
| ListReleases | {} | contracts Contracts | List the contract releases this loader trusts. It admits an artifact only against these. |
| Load | artifact Blob | module Id | Stage verified bytes for this epoch without execution or grants. |
| Locate | instance Id | process Id | Resolve a live loader instance to its process for authorized supervision. |
| Replace | instance Id, artifact Blob | replacement Id | Switch compatible providers at one publication boundary. |
| Require | role Contract | instance Id | Select or start a provider of this exact role. |
| Unload | module Id | {} | Release inactive staged bytes. |

Declared errors — Interrupted, Rejected.

## os.platform#Platform · 0.4.1

Host facilities used by trusted system components only.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| Access | facility Id, operation Id, payload Blob | payload Blob | Perform one operation of a facility for the kernel and return its encoded outcome. Only the kernel calls it, for a process whose link names the facility. |
| Discard | domain Id | {} | Reclaim the stopped domain and its leases. |
| Dispatch | domain Id, thread Id, budget Amount | cause Cause, exitCode? Integer | Run until a trap, yield, exit, fault or budget expiry. |
| Interrupt | domain Id | {} | Recover control even if the program refuses to yield. |
| Now | {} | tick Tick | Read monotonic time in profile units. |
| Prepare | profile Id, image Blob | domain Id | Reserve a stopped private domain for one process. |
| Probe | {} | profiles Ids, facilities Ids, bounds Bounds | Report supported execution profiles and named facilities. |
| Receive | domain Id, thread Id | alias? Id, operation? Id, payload Blob | Read what a thread left at its last return: after TRAP the invocation it submitted, after EXIT its encoded result. |
| Transfer | domain Id, thread Id, entry? Id, payload Blob | {} | Hand a stopped thread its entry and encoded arguments, or a trapped thread the encoded outcome of its invocation. |

Declared errors — Interrupted, Rejected.

## os.process#Process · 0.4.2

The single process interface for the loader, utilities and authorized programs.

| Operation | Input | Output | Guarantee |
|---|---|---|---|
| ForkThread | process Id, entry Id | thread Id | Create a suspended thread at a declared local entry. |
| Inspect | target Id | state State | Return the current lifecycle state. |
| Kill | process Id | {} | Stop all threads and reclaim process-owned resources. |
| Origin | {} | process Id, tick Amount, roles Ids | Return the process whose call the current thread handles, the roles the loader bound that process to, and the tick the kernel accepted it. A thread that handles no call is MISSING. |
| Resume | target Id | {} | Remove the applicable suspension without satisfying outstanding waits. |
| Spawn | module Id | process Id, thread Id | Create a stopped process for a validated staged module under loader authority, and return it with its initial thread. The process can accept calls once that thread is WAITING. |
| Suspend | target Id | {} | Preserve continuation and prevent scheduling. |
| Wait | process Id | end End, code? Integer | Wait for termination and read the retained exit status. |
| Yield | {} | {} | Relinquish the current thread's turn. |

Declared errors — Interrupted, Rejected.

## Shared shapes

| Name | Definition |
|---|---|
| Amount | long min 1 |
| Arguments | list of String |
| Artifacts | list of Blob |
| Bounds | ticksPerSecond Amount, interruptTicks Amount, transitionTicks Amount, maxPayloadBytes Amount, limits Limits |
| Cause | YIELD, TRAP, EXPIRED, EXIT, FAULT |
| Choice | role Contract, artifact Id |
| Choices | list of Choice |
| Contract | service Id, version Id, pin Id |
| Contracts | list of Contract |
| End | EXITED, KILLED, FAULTED |
| Id | string min 1 |
| Ids | list of Id |
| Import | alias Id, contract Contract, optional Boolean |
| Imports | list of Import |
| Interrupted | outcome Outcome |
| Limits | memoryBytes Amount, threads Amount, outstandingCalls Amount |
| Manifest | name Id, version Id, profile Id, imagePin Id, imports Imports, exports Contracts, needs Needs, limits Limits |
| Need | target Id, action Id |
| Needs | list of Need |
| Outcome | FAILED, UNKNOWN, CANCELLED |
| Plan | profile Id, roles Contracts, choices Choices, seeds Artifacts, policy Id |
| Reason | INVALID, DENIED, MISSING, CONFLICT, UNSUPPORTED, EXHAUSTED, BUSY, CLOSED, TIMEOUT |
| Rejected | reason Reason |
| Right | subject Id, target Id, action Id |
| State | SUSPENDED, READY, RUNNING, WAITING, ACTIVE, TERMINATED |
| Tick | long min 0 |
