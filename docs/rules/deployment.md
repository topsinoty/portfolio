---
type: reference
---

# Deployment, desktop and CV rules

A deployment supplies a profile and a boot plan. A product selects the modules its init starts. No concrete runtime, IDL projection, hash algorithm, packaging syntax or scheduler is implied by the portable core.

## Required profile declaration

Record the build identity. List every participant that holds a privilege, and what it can do (F05). Provide the following data with units and an enforcement method. Empty or unbounded values for a mandatory bound invalidate the profile.

| Area        | Required choices                                                                                                                                           |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Execution   | Accepted image types, typed entry convention, export verification before execution, thread support, interruption mechanism and lane count                  |
| Artifact    | Manifest encoding, canonical identity inputs, content pin method, contract source, size limits and strict duplicate/unknown field rules                    |
| Transport   | ABI type mapping, error mapping, transfer and sharing semantics, queue capacity, payload units, waiting and cancellation                                   |
| Clock       | Tick frequency, monotonic origin, suspension treatment, overflow, finite interruption and lifecycle deadlines                                              |
| Arbitration | Per-process limits and aggregate capacity for memory, threads, calls, leases and control reserve. Scheduling policy, fairness guarantee and priority rules |
| Security    | Enforced domain boundary, mediation of all external access, who may stage, excluded threats and evidence                                                   |
| Failure     | Fault observation, shutdown order, recovery bounds, cleanup verification, quarantine and reset procedure                                                   |

The boot plan names the kernel, the seeds, and the init with its arguments (S16). A seed is staged with the needs its manifest declares, and the plan is the deployment's consent to them, so the deployment reviews them in the seeds' manifests. An installed module is staged with the needs the visitor allowed (S14). The host runs the bootloader with the addresses of the profile and the seeds, the init and its arguments (B03). No module is entitled to ambient access.

## First deployment · client desktop

This claim includes the core, the S rules and the D checks below. These are deployment requirements. Another operating system using the core need not implement them.

| ID  | Binding rule                                                                                                                                                                                                                                                                                                                                            | Acceptance check                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D01 | Run system logic locally, in independently stoppable execution hosts. Kernel and server computations MUST stay outside the presentation context. A running application MUST NOT keep the desktop from serving another action, and closing its window MUST stop it. A host adapter MUST NOT implement package policy.                                    | Hang one application. Display and peers remain responsive. Termination and cleanup are observable.                                                                                        |
| D02 | The system MUST request the desktop by its DisplayManager role. Only the presentation adapter may manipulate the page.                                                                                                                                                                                                                                  | Replace the provider with a differently named approved package. The desktop opens without a core change.                                                                                  |
| D03 | The session MUST preserve window applications, stable keys, geometry, minimization, stacking, focus and what each window holds, its text and its unfinished input, against a matching file revision.                                                                                                                                                    | Arrange two terminals, commit, reload and compare all values. Do not replay commands or restore process IDs or grants.                                                                    |
| D04 | Restoration MUST validate the complete checkpoint before exposing it, stage again only what the visitor allowed and report missing or denied participants without destroying saved data.                                                                                                                                                                | Remove an allowed app and reload. Its window is reported missing. The saved state survives.                                                                                               |
| D05 | Package installation MUST be an ordinary authorized program. Reset MUST be an action of the display manager, as Close is: it closes every window and commits an empty session. A process that is stopped with work unfinished, or that crashes, MUST be cleaned up and reported once to the system journal. Closing an idle application is not a fault. | Disable the role provider. No built-in fallback bypasses normal admission. Reset with windows open and observe their processes end and an empty desktop. Force a crash and count records. |

## First product · static CV

This claim includes the client desktop claim.

| ID  | Binding rule                                                                                                                                      | Acceptance check                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| U01 | The CV MUST be complete as static HTML. No system code may load before explicit entry.                                                            | Disable scripting and read the document. Inspect the network and execution trace before entry. |
| U02 | Hosting MUST require file serving only. User interaction starts the bootloader. Changing a local copy MUST require no remote application service. | Serve a copy from a static host. Enter, use and reload the system with no application backend. |
