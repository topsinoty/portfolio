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
