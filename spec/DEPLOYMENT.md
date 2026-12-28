# Deployment and product claims · 0.4.0

A deployment supplies a trusted profile, boot plan and independent trust policy. A product selects its required roles. No concrete runtime, IDL projection, hash algorithm, packaging syntax or scheduler is implied by the portable core.

## Required profile declaration

Record the build identity and exact specification revision. List all trusted participants and the privileges each can exercise. Provide the following data with units and an enforcement method. Empty or unbounded values for a mandatory bound invalidate the profile.

| Area        | Required choices                                                                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Execution   | Accepted image types, typed entry convention, link metadata verification before execution, thread support, interruption mechanism and lane count           |
| Artifact    | Manifest encoding, canonical identity inputs, content pin method, trusted release source, size limits and strict duplicate/unknown field rules             |
| Transport   | ABI type mapping, error mapping, transfer and sharing semantics, queue capacity, payload units, waiting and cancellation                                   |
| Clock       | Tick frequency, monotonic origin, suspension treatment, overflow, finite interruption and lifecycle deadlines                                              |
| Arbitration | Per-process limits and aggregate capacity for memory, threads, calls, leases and control reserve. Scheduling policy, fairness guarantee and priority rules |
| Security    | Enforced domain boundary, mediation of all external access, authority decision makers, revocation behavior, excluded threats and evidence                  |
| Failure     | Fault observation, shutdown order, recovery bounds, cleanup verification, quarantine and reset procedure                                                   |

The boot plan selects roles by exact reference. Its choices field maps roles to verified module IDs. A profile identifies any authorized policy inputs. The trust policy approves each need for a role and names the roles that may use each facility. The loader grants a need, or links a facility, only for a module bound to such a role. The deployment can derive the policy from the manifests of its seeds with Boot.Derive, and is still responsible for reviewing what it approves. The deployment passes the contents of the profile, the policy, the contract catalog and its bundles to Boot.Start. No application is entitled to ambient access.

## First deployment · client desktop

This claim includes the core, S01–S12 and the D checks below. These are deployment requirements. Another operating system using the core need not implement them.

| ID  | Binding rule                                                                                                                                                                                                                                                                                                         | Acceptance check                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| D01 | Run system logic locally, in independently stoppable execution hosts. Kernel and server computations MUST stay outside the presentation context. A running application MUST NOT keep the desktop from serving another action, and closing its window MUST stop it. A host adapter MUST NOT implement package policy. | Hang one application. Display and peers remain responsive. Termination and cleanup are observable.                     |
| D02 | The system MUST request the desktop by its DisplayManager role. Only the presentation adapter may manipulate the page.                                                                                                                                                                                               | Replace the provider with a differently named approved package. The desktop opens without a core change.               |
| D03 | The session MUST preserve window roles, stable keys, geometry, minimization, stacking, focus, terminal input drafts, transcripts and working directories against a matching file revision.                                                                                                                           | Arrange two terminals, commit, reload and compare all values. Do not replay commands or restore process IDs or grants. |
| D04 | Restoration MUST validate the complete checkpoint before exposing it, reauthorize affected roles and report missing or denied participants without destroying saved data.                                                                                                                                            | Revoke a right and reload. The protected operation is unavailable. The saved state survives.                           |
| D05 | Package installation and reset MUST be ordinary authorized programs. A hung process MUST be stopped, cleaned up and reported once to the system journal.                                                                                                                                                             | Disable the role provider. No built-in fallback bypasses normal admission. Force a crash and count records.            |

## First product · static CV

This claim includes the client desktop claim.

| ID  | Binding rule                                                                                                                                     | Acceptance check                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| U01 | The CV MUST be complete as static HTML. No system code may load before explicit entry.                                                           | Disable scripting and read the document. Inspect the network and execution trace before entry. |
| U02 | Hosting MUST require file serving only. User interaction initiates Boot.Start. Changing a local copy MUST require no remote application service. | Serve a copy from a static host. Enter, use and reload the system with no application backend. |
