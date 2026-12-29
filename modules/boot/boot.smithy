$version: "2"

namespace os.boot

use os.types#Amount
use os.types#Artifacts
use os.types#Choices
use os.types#Contracts
use os.types#Id
use os.types#Interrupted
use os.types#Plan
use os.types#Rejected

/// Controller retained for orderly shutdown and recovery.
service Boot {
    version: "0.4.2"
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

/// Return only after every required role has exactly one ready provider. The deployment supplies the exact bytes of the profile and policy the plan names, of the catalog of trusted contract releases, and of the bundle of every release in it.
operation Start {
    input := {
        @required
        plan: Plan

        @required
        profile: Blob

        @required
        policy: Blob

        @required
        catalog: Blob

        @required
        bundles: Artifacts
    }

    output := {
        @required
        epoch: Id
    }
}

/// Stop consumers before providers and release the epoch.
operation Shutdown {
    input := {
        @required
        epoch: Id
    }
}

/// Hand one user action from the presentation adapter to the DisplayManager role, as one of its operations and that operation's encoded input, and return the operation's encoded output.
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

/// Advance the live epoch for up to budget ticks. The platform calls it whenever an event may make a thread eligible, and the result says whether work is left.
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

/// Derive what a plan leaves to its seeds: the exact contract of each role, the module of each choice, and the policy that approves what each seed declares for the roles it fills. It changes nothing and is allowed with or without a live epoch.
operation Derive {
    input := {
        @required
        plan: Blob

        @required
        profile: Blob

        @required
        catalog: Blob

        @required
        bundles: Artifacts

        @required
        seeds: Artifacts
    }

    output := {
        @required
        roles: Contracts

        @required
        choices: Choices

        @required
        policy: Blob
    }
}
