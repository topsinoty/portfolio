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

## Contract authority

| ID  | Binding rule                                                                                                                                                                                                                                                                                                                                                    | Acceptance check                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01 | Smithy 2.0 MUST be the sole public signature authority. Every public operation MUST define inputs, outputs, errors, semantics, units where relevant, effects and retry rules before implementation acceptance.                                                                                                                                                  | Compare the published model, documentation and exported signatures. Fail on any omitted parameter or conflicting declaration.                                                                             |
| C02 | Imports MUST expose typed operations. Implementations MUST NOT require callers to implement generic message switches, tickets, replay loops or serialized argument strings for typed calls.                                                                                                                                                                     | Invoke a typed read that suspends and resumes. The consumer sees the declared record or error without transport state.                                                                                    |
| C03 | Only declared exports MAY be invoked externally. Missing handlers, extra callable surface or changed signatures MUST prevent loading.                                                                                                                                                                                                                           | Add a private helper. It remains unreachable. Omit a declared implementation or export an extra symbol publicly and load fails INVALID.                                                                   |
| C04 | Each release MUST have one immutable pin per service/version. A trusted release reference MUST be obtained independently of the artifact claiming it. An artifact MAY introduce a contract the trusted releases lack. It MUST NOT use the `os` namespace, redefine a trusted release, or give a service and version another pin than a staged artifact gave it. | Substitute a new bundle with the same name and version and a self-supplied pin. Admission fails. Load one artifact that introduces a contract and one that calls it, and the call is typed on both sides. |
| C05 | A developer MUST be able to obtain the exact bundle without running a provider. The model MUST include all referenced non-prelude shapes and inherited errors.                                                                                                                                                                                                  | Verify an offline release, traverse its references and validate its AST with no provider installed.                                                                                                       |
| C06 | The loader MUST match all three reference fields. Alternate representations MUST preserve values, constraints, ownership, errors and operation identity.                                                                                                                                                                                                        | Change one field at a time. No silent substitution. An unrepresentable type returns UNSUPPORTED.                                                                                                          |
| C07 | A public change MUST receive a fresh version and compatibility review. Never reuse a released pin for changed bytes.                                                                                                                                                                                                                                            | Diff against the previous release, review changed effects separately and rerun the previous cases for any compatibility claim.                                                                            |

## Artifact boundary

Identity covers the original manifest bytes under the selected profile. Human-readable names and versions are labels. A module ID cannot serve as authority. An import names the desired role, never its implementation. A zero-import computation is valid.

| ID  | Binding rule                                                                                                                                                                      | Acceptance check                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| M01 | The manifest MUST bind one supported profile, image pin, unique import aliases, distinct exports, distinct target/action needs and positive resource limits.                      | Test duplicate aliases, repeated needs, invalid pins and zero limits. Each fails INVALID.                                       |
| M02 | Each artifact MUST contain exactly its verified image, manifest and one bundle per distinct referenced triple, including optional imports.                                        | Submit a missing, duplicate, altered or unrelated bundle. No staging, execution or new rights.                                  |
| M03 | The OS MUST accept artifact bytes independently of where they originated. Core admission MUST NOT fetch a package, inspect source or invoke a compiler.                           | Disable network and storage, deny tool execution and load a valid in-memory artifact.                                           |
| M04 | A module MUST be permitted to export a pure function without any universal lifecycle, persistence or watchdog method. A program and a driver MUST follow the same admission path. | Load a stateless two-operation service, a command and a driver through Loader.Load.                                             |
| M05 | Acquisition, installation, staging and activation MUST remain independently observable. A successful earlier step MUST NOT imply a later step.                                    | Install an artifact while its provider is missing. Confirm no process or authority. Require its activation and observe MISSING. |

## Required identity conventions

An **identifier** is a nonempty opaque value that names exactly one entity within its declared scope and lifetime. A **generation** is the interval for which a particular instance serves a role. A **handle** is a local reference whose interpretation depends on the caller and epoch. Neither equality of labels nor a copied handle establishes access. A **signature** describes the types of arguments, results and errors for one operation. An **alias** names an import inside a single module.

Names and pins use exact comparison. Implementations preserve the original bytes of a published release. A list's order is significant. The order of structure members is immaterial. Absence of an optional member is distinct from any present value. A field without a declared default has no implicit default. Service-level errors apply to every operation. A missing input or output denotes the Smithy Unit shape.

The trusted profile declares a closed set of target namespaces and actions. Manifest imports identify possible calls, exports identify possible provisions and needs identify the corresponding permitted target/action requests. Policy maps an alias or facility to a concrete target. Only explicitly granted operations may execute. The effective resource ceiling is the smaller of the manifest request and authorized limit. Reject admission if a required minimum cannot be met. No package acquires new authority by editing its manifest.
