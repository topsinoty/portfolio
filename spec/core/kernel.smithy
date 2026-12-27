$version: "2"
namespace os.kernel

use os.types#Amount
use os.types#Contract
use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Right

/// Privileged mechanisms for isolation, authority, communication and accounting.
service Kernel {
    version: "0.4.1"
    operations: [
        Initialize
        Reserve
        Release
        Grant
        Revoke
        Link
        Unlink
        Run
        Halt
    ]
    errors: [Rejected, Interrupted]
}

/// Establish epoch state and the trusted loader context.
operation Initialize {
    input := {
        @required
        epoch: Id
        @required
        policy: Id
    }
}

/// Reserve capacity atomically within the process limit.
operation Reserve {
    input := {
        @required
        process: Id
        @required
        resource: Id
        @required
        amount: Amount
    }
    output := {
        @required
        lease: Id
    }
}

/// Invalidate the lease and restore capacity.
operation Release {
    input := {
        @required
        lease: Id
    }
}

/// Apply a policy-approved right to the exact subject in this epoch.
operation Grant {
    input := {
        @required
        right: Right
    }
    output := {
        @required
        grant: Id
    }
}

/// Invalidate the grant and dependent bindings before returning.
operation Revoke {
    input := {
        @required
        grant: Id
    }
}

/// Connect an authorized typed import to the matching export.
operation Link {
    input := {
        @required
        consumer: Id
        @required
        provider: Id
        @required
        alias: Id
        @required
        contract: Contract
    }
}

/// Close that route and resolve outstanding calls.
operation Unlink {
    input := {
        @required
        consumer: Id
        @required
        alias: Id
    }
}

/// Reclaim all remaining kernel state.
operation Halt {
    input := {
        @required
        epoch: Id
    }
}

/// Dispatch eligible threads for up to budget ticks. The platform calls it whenever an event may make a thread eligible.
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
