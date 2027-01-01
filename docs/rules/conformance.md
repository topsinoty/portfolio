---
type: reference
---

# Conformance rules

**Conformance** means the implementation satisfies every mandatory core rule for its declared profile. A **verification record** identifies the rule, the exact build and profile tested, the observed result and reproducible evidence. A **release** identifies an immutable set of contracts and their behavioral requirements.

| ID  | Binding rule                                                                                                                                                               | Acceptance check                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| V02 | Tests MUST include valid, malformed, unauthorized, boundary, concurrent, interrupted and cleanup paths where applicable. A positive functional demo alone is insufficient. | Link each negative scenario to a repeatable test or recorded inspection. Reproduce at least one failure injection per component. |
| V03 | Public changes MUST update definitions, Smithy, affected rule checks and release identity together. No silent weakening or reuse of retired requirement IDs.               | Compare the release records. A changed observable behavior with unchanged acceptance criteria blocks publication.                |

A modeled error, a documented failure and a verified implementation are separate claims. A test names the rules it checks, and a reviewer decides whether the tests prove each rule.

V01 and V04, which required an evidence report for every rule, are retired (V03).

## Scope of the release

The portable core comprises F, C, M, P, B, K, I, Q, R and V rules. S rules apply when their services are claimed. D rules apply to the client desktop deployment and U rules to the static CV product. The core has no dependency on either deployment.
