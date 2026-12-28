# Implementation instructions

1. Read the core specification under docs/ and the corresponding Smithy files under core/ before editing. Include SERVICES.md and DEPLOYMENT.md only for affected claims.
2. Identify the requirement IDs and owner for each changed behavior. Keep the public model authoritative. Add or update a failing conformance case before changing observable behavior.
3. No language detection, privileged app entry paths, unmediated resources, hardcoded provider selection or duplicate interface definitions. Code must not relax isolation to pass a test.
4. Validate Smithy and compare it with the release it revises. Run affected positive, negative, interruption and cleanup checks. Retain the build/profile identity and evidence.
5. Reject changes that violate any applicable rule. Resolve contradictory requirements explicitly in a versioned revision. Never mark missing evidence as a pass.
