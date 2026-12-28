# Implementation baseline · 0.4.0

Start with CORE.md. It combines the normative documents in docs/ and the generated CORE-API.md. Services and product-specific requirements have separate files. The portable core validates on its own.

| Path                         | Use                                                                      |
| ---------------------------- | ------------------------------------------------------------------------ |
| AGENTS.md                    | Implementation instructions for contributors                             |
| docs/                        | Authoritative definitions, invariants, lifecycle and acceptance criteria |
| core/                        | Smithy 2.0 signatures for four responsibilities and their shared types   |
| services/                    | Separately selectable service contracts, built against core/             |
| SERVICES.md                  | Conditional service obligations                                          |
| DEPLOYMENT.md                | Deployment declaration, client desktop and static CV checks              |
| dist/core.json               | Portable Smithy AST                                                      |
| dist/os.json                 | Combined AST including services                                          |
| REFERENCE.md                 | Generated combined signature reference                                   |
| conformance/requirements.csv | All rules with acceptance checks                                         |
| conformance/template.json    | Blank evidence record, deliberately unverified                           |
| tools/                       | Optional external documentation and audit utilities                      |

## Implementation gate

Copy the template into a review directory alongside evidence files. Set claim to core, desktop or cv. For core, services is a list of additional S rule IDs. Include every rule for each claimed service, including S02 and S03 together for Packages and S06–S08 together for Files. Desktop includes every S and D rule. CV adds U rules.

Identify a specific build, profile and reviewer. For each required ID supply status PASS, a relative file path and the lowercase SHA-256 of that file. Evidence should show the build, triggering action, expected result, actual result and reviewer assessment. A combined report may cover multiple IDs if each result is separately identifiable. Check actual ownership and trust assumptions in review. Do not mark a test PASS merely because the interface compiles.

    python3 -B tools/gate.py path/to/report.json

Exit 1 indicates missing or failed evidence. Exit 2 indicates invalid input. Exit 0 confirms file accounting only. The utility cannot establish the truth of a report, authenticate a reviewer or certify a running OS. The supplied template must fail. No production implementation is included.

## Reproduce the release checks

Use Smithy CLI 1.58.0 and Python 3.10+ from the release root. Test on a clean copy. The external tools do not form part of the OS.

    smithy validate core
    smithy validate core services
    smithy diff --old core --new dist/core.json
    smithy validate dist/os.json
    python3 -B tools/selftest.py

To regenerate the derived files after an approved draft change run the following, then repeat validation.

    smithy ast core > dist/core.json
    smithy ast core services > dist/os.json
    python3 -B tools/reference.py --core
    python3 -B tools/reference.py
    python3 -B tools/matrix.py
    python3 -B tools/assemble.py

## Differences from 0.4.0

os.platform#Platform 0.4.1 adds Receive and Transfer, so the kernel can read a trapped invocation, return its outcome and start a thread at an entry with arguments. os.kernel#Kernel 0.4.1 adds Run, through which the platform hands the kernel control. os.process#Process 0.4.1 adds Origin, the kernel-stamped caller and tick of the call a thread handles. os.platform#Platform 0.4.1 also adds Access, through which the kernel forwards a call to a facility, and rule P09 governs it. os.presentation#Presentation 0.4.1 is the presentation facility that S12 names. os.boot#Boot 0.4.1 adds Deliver, the one path by which user input reaches the system: the presentation adapter hands an action to the DisplayManager role, and rule B08 governs it. os.displaymanager#DisplayManager 0.4.1 adds Open, Place, Minimize, Focus, Close and Draft, the window actions D03 preserves. os.displaymanager#DisplayManager 0.4.2 adds Submit, which runs a terminal's draft through the Program role (S05), the path D05 requires for installation and reset. os.storage#Storage 0.4.1 is the durable storage facility that Files and Session keep their state in, so a reload restores it. os.supervisor#Supervisor 0.4.1 adds Investigate, through which a caller other than the target makes expired watches investigated, and an optional role on Watch, the role required again after a hung target is stopped and cleaned up; a watch's deadlines count from the kernel-stamped tick of its Watch and Progress calls. os.authorization#Authorization is withdrawn: authority is decided where it applies, against the policy each service declares, and rule S04 now states that obligation; the loader, granting what the trust policy approves at activation, is the one decision maker I03 designates. The new rule B09 requires the bootloader to use the kernel only through os.kernel#Kernel and os.process#Process, so a deployment can start with any conforming kernel artifact without rebuilding the bootloader. os.program#Program 0.4.1 adds the program's manifest name to Run, so a command says which program it runs, and rule S05 states how that name resolves; os.displaymanager#DisplayManager 0.4.3 takes it from the first word Submit runs. os.process#Process 0.4.2 adds to Origin the roles the loader bound the caller to, so a service's policy can name who asks. os.boot#Boot 0.4.2 gives Start the contents of the profile, the policy, the contract catalog and its bundles, and rule B02 refuses a malformed one, so the settings are not part of the bootloader. It also adds Derive, which derives the pinned roles, the choices and the policy from the seeds' manifests, and rule B10 governs it. os.loader#Loader 0.4.1 also adds Launch and Cancel, os.displaymanager#DisplayManager 0.4.3 adds Finish, and os.session#Session 0.4.1 returns the revision Save commits and refuses a stale one, so a running program never holds the desktop. See rule S05, rule S11, rule B08 and rule D01. os.loader#Loader 0.4.1 adds ListReleases and GetRelease, so Catalog publishes exactly the releases the loader enforces. os.kernel#Kernel 0.4.2 is the whole surface the bootloader needs from a kernel: Initialize takes the profile's capacity, Stage holds a verified image, Invoke, Take and Abandon carry the bootloader's own calls, Receive, Answer and Forward carry the calls the loader decides, and Retarget moves links to a successor. os.process#Process 0.4.2 also returns the initial thread from Spawn, so readiness can be read through Inspect. os.boot#Boot 0.4.2 also adds Run, through which the platform drives the bootloader. Nothing else changes.

## Differences from 0.3.0

This is a breaking release. No migration or technology compatibility is assumed. The portable core excludes product roles. Probe publishes operating bounds. Thread outcomes and dispatch causes are typed. Manifests carry explicit target/action needs and process ceilings. Link and Unlink identify the local alias. Locate maps an instance to its process for authorized supervision. Existing manifests, profiles and generated bindings need revalidation. There is no mandatory serialization format, IDL projection, compiler, host environment or executable format.
