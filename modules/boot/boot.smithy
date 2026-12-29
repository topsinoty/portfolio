$version: "2"

namespace os.boot

use os.types#Amount
use os.types#Contract
use os.types#Contracts
use os.types#Id
use os.types#Interrupted
use os.types#ModuleId
use os.types#Rejected

/// Controller retained for orderly shutdown and recovery. Refused with BUSY while another operation of Boot runs.
service Boot {
    version: "0.5.0"
    operations: [
        Start
        Shutdown
        Deliver
        Run
        Derive
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Return only after every required role has exactly one ready provider. The deployment supplies the exact bytes of the profile the plan names, the policy it names, and every contract release the epoch trusts. Refused with CONFLICT while an epoch is live or for a role chosen twice, DENIED after a cleanup that could not be confirmed, UNSUPPORTED when the platform cannot meet the profile, INVALID for contents that do not match the plan or a pin, TIMEOUT when a role is not ready in time, FAILED when a module a role needs ends before it is ready, and as Loader.Load and Loader.Require are.
operation Start {
    input := {
        @required
        plan: Plan

        @required
        profile: Blob

        @required
        policy: Policy

        @required
        releases: Releases
    }

    output := {
        @required
        epoch: Id
    }
}

/// Refuse new work, let admitted work finish within the transition bound, stop consumers before providers and release the epoch. Refused with CLOSED for any other epoch and BUSY when the cleanup could not be confirmed.
operation Shutdown {
    input := {
        @required
        epoch: Id
    }
}

/// Hand one user action from the presentation adapter to the DisplayManager role, as one of its operations and that operation's encoded input, and return the operation's encoded output. Refused with INVALID for OpenDesktop and an input that is not one encoded record, and CLOSED without a live epoch.
operation Deliver {
    input := {
        @required
        operation: Id

        @required
        input: Blob
    }

    output := {
        @required
        output: Blob
    }
}

/// Advance the live epoch for up to budget ticks. The platform calls it whenever an event may make a thread eligible, and the result says whether work is left. Refused with CLOSED without a live epoch.
operation Run {
    input := {
        @required
        budget: Amount
    }

    output := {
        @required
        ready: Boolean
    }
}

/// Derive what a written plan leaves to its seeds: the exact contract of each role, the module of each choice, and the policy that approves what each seed declares for the roles it fills. It is allowed with or without a live epoch. Refused with INVALID for a malformed plan or seeds other than the ones it names, UNSUPPORTED for a plan of another profile, MISSING for a role no seed supplies and CONFLICT for one that several releases supply.
@readonly
operation Derive {
    input := {
        @required
        source: Blob

        @required
        profile: Blob

        @required
        releases: Releases

        @required
        seeds: Artifacts
    }

    output := {
        @required
        roles: Contracts

        @required
        choices: Choices

        @required
        policy: Policy
    }
}

list Artifacts {
    member: Blob
}

/// A contract the loader trusts, the name its interface has in a component, and its exact bundle bytes, which the pin identifies.
structure Release {
    @required
    contract: Contract

    @required
    interface: Id

    @required
    bundle: Blob
}

list Releases {
    member: Release
}

/// Approval for the providers of one role, named by its service, to perform one action on one target.
structure Rule {
    @required
    role: Id

    @required
    target: Id

    @required
    action: Id
}

list Rules {
    member: Rule
}

/// Permission for the providers of one role to be linked to one platform service.
structure Facility {
    @required
    service: Id

    @required
    role: Id
}

list Facilities {
    member: Facility
}

/// What the deployment approves. It grants nothing that it does not list.
structure Policy {
    @required
    id: Id

    @required
    approve: Rules

    @required
    facilities: Facilities
}

/// The module that supplies one role.
structure Choice {
    @required
    role: Contract

    @required
    module: ModuleId
}

list Choices {
    member: Choice
}

structure Plan {
    @required
    profile: Id

    @required
    roles: Contracts

    @required
    choices: Choices

    @required
    seeds: Artifacts

    @required
    policy: Id
}
