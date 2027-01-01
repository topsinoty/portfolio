---
type: reference
---

# Contract and module rules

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
| Instance           | One process of a module, with fresh runtime identity and authority.                                   |
| Package            | An artifact that pkgm keeps.                                                                          |
| Installation       | Retention of an artifact for later use.                                                               |
| Program            | A module that serves os.program#Program, whose Run the kernel calls as main (K08).                    |
| Application        | A program that has a window, which it got with its first Display call (S13).                          |
| Driver             | A module translating a typed interface into operations on an assigned facility.                       |
| Service            | Functionality offered under one contract.                                                             |
| Export             | A declared service implemented by an image.                                                           |
| Import             | A required or optional service dependency identified by a local alias and contract reference.         |
| Provider           | A live process whose staged module serves a service (Q07).                                            |
| Consumer           | A participant using an imported service.                                                              |
| Role               | A service as callers ask for it, which the one live process that serves it fills.                     |
| ABI                | The execution profile's rules for representing, calling and returning typed values across a boundary. |

## Contract authority

| ID  | Binding rule                                                                                                                                                                                                                                     | Acceptance check                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01 | Smithy 2.0 MUST be the sole public signature authority. Every public operation MUST define inputs, outputs, errors, semantics, units where relevant, effects and retry rules before implementation acceptance.                                   | Compare the published model, documentation and exported signatures. Fail on any omitted parameter or conflicting declaration.                                                                                                                                                    |
| C02 | Imports MUST expose typed operations. Implementations MUST NOT require callers to implement generic message switches, tickets, replay loops or serialized argument strings for typed calls.                                                      | Invoke a typed read that suspends and resumes. The consumer sees the declared record or error without transport state.                                                                                                                                                           |
| C03 | Only declared exports MAY be invoked externally. Missing handlers, extra callable surface or changed signatures MUST keep the module from running.                                                                                               | Add a private helper. It remains unreachable. Omit a declared implementation or export an extra symbol publicly, and Spawn of it fails with no code of it run.                                                                                                                   |
| C04 | Each contract version MUST have one immutable pin, which identifies the exact bytes of its bundle. Pins name contracts; they grant nothing. An artifact MAY bring the bundle of a contract it introduces, which MUST NOT use the `os` namespace. | Change a bundle under the same name and version. The contracts check refuses it (C07). Install one artifact that introduces a contract and one that calls it, and the call is typed on both sides.                                                                               |
| C05 | A developer MUST be able to obtain the exact bundle without running a provider. The model MUST include all referenced non-prelude shapes and inherited errors.                                                                                   | Verify an offline release, traverse its references and validate its AST with no provider installed.                                                                                                                                                                              |
| C07 | A public change MUST receive a fresh version and compatibility review. Never reuse a released pin, or the version of a release, for changed bytes, and a project MUST take exactly the release its lock records.                                 | Diff against the previous release, review changed effects separately and rerun the previous cases for any compatibility claim. Publish other bytes under a published version: `oscli publish` refuses it. Serve another archive under a locked version: `oscli sync` refuses it. |

## Artifact boundary

Identity covers the original manifest bytes under the selected profile. Human-readable names and versions are labels. A module ID cannot serve as authority. An import names the desired role, never its implementation. A zero-import computation is valid.

| ID  | Binding rule                                                                                                                                                                                     | Acceptance check                                                                                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M01 | The manifest MUST bind one supported profile, image pin, unique import aliases, distinct exports, distinct target/action needs and positive resource limits.                                     | Test duplicate aliases, repeated needs, invalid pins and zero limits. Each fails INVALID.                                                                                |
| M02 | Each artifact MUST contain exactly its image, its manifest and the bundle of each contract it introduces.                                                                                        | Pack an app and read it with the shared artifact reader. It holds the image, the manifest and its own bundles only. Install a truncated artifact: INVALID and no record. |
| M03 | The OS MUST accept artifact bytes independently of where they originated. Staging and spawning MUST NOT fetch a package, inspect source or invoke a compiler.                                    | Disable the network, deny tool execution and boot from seeds given as bytes.                                                                                             |
| M04 | A module MUST be permitted to export a pure function without any universal lifecycle, persistence or watchdog method. A program, a service and a driver MUST be staged and spawned the same way. | Stage and spawn a stateless two-operation service, a program and a driver through Kernel.Stage and Process.Spawn.                                                        |
| M05 | Installation, approval, staging and running MUST remain separate steps. A successful earlier step MUST NOT imply a later step.                                                                   | Install an artifact. It is listed, not staged, and Spawn returns MISSING. Allow it. It is staged, and no process of it runs until something spawns it.                   |

## Required identity conventions

An **identifier** is a nonempty opaque value that names exactly one entity within its declared scope and lifetime. A **generation** is the interval for which a particular instance serves a role. A **handle** is a local reference whose interpretation depends on the caller and epoch. Neither equality of labels nor a copied handle establishes access. A **signature** describes the types of arguments, results and errors for one operation. An **alias** names an import inside a single module.

Names and pins use exact comparison. Implementations preserve the original bytes of a published release. A list's order is significant. The order of structure members is immaterial. Absence of an optional member is distinct from any present value. A field without a declared default has no implicit default. Service-level errors apply to every operation. A missing input or output denotes the Smithy Unit shape.

The profile declares a closed set of target namespaces and actions. Manifest imports identify possible calls, exports identify possible provisions and needs identify the target/action pairs a process asks for. A process holds only what its module was staged with (K09), which for an installed module is what the visitor allowed (S14). The effective resource ceiling is the smaller of the manifest request and the profile's limit. Reject a spawn if a required minimum cannot be met. A module whose manifest changes is a new installation, which the visitor must allow again.
