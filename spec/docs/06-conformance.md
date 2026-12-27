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
