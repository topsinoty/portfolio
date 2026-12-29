$version: "2"

namespace os.kernel

use os.types#Amount
use os.types#Contract
use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Limits
use os.types#Needs
use os.types#Rejected
use os.types#Right

/// Privileged mechanisms for isolation, authority, communication and accounting.
service Kernel {
    version: "0.4.4"
    operations: [
        Initialize
        Reserve
        Release
        Grant
        Revoke
        Link
        Unlink
        Retarget
        Stage
        Invoke
        Take
        Abandon
        Receive
        Answer
        Forward
        Run
        Halt
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Establish epoch state, the trusted loader context and the capacity the profile declares.
operation Initialize {
    input := {
        @required
        epoch: Id

        @required
        policy: Id

        @required
        capacity: Capacity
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

/// Connect an authorized typed import to the matching export. The provider is a process, or one of kernel, loader, platform, programs and absent. The kernel serves kernel itself, hands loader and programs to the loader through Receive, forwards platform to the facility, and answers an authorized call to absent with MISSING. When a provider process ends, the links of its surviving consumers become absent.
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

/// Dispatch eligible threads for up to budget ticks. It returns early when a call waits for the loader. The bootloader calls it from Boot.Run.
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

/// What the profile allows the whole epoch, and the ceiling of any one process.
structure Capacity {
    @required
    limits: Limits

    @required
    memoryBytes: Amount

    @required
    threads: Amount

    @required
    outstandingCalls: Amount

    @required
    leases: Amount

    @required
    controlThreads: Amount

    @required
    queue: Amount

    @required
    maxPayloadBytes: Amount

    @required
    budget: Amount
}

/// A call that waits for the loader, with its encoded arguments.
structure Asked {
    @required
    call: Id

    @required
    service: Id

    @required
    operation: Id

    @required
    payload: Blob
}

/// Hold a verified image, its limits, needs and roles, so that Process.Spawn can start it. A module staged again replaces the earlier entry.
operation Stage {
    input := {
        @required
        module: Id

        @required
        profile: Id

        @required
        image: Blob

        @required
        limits: Limits

        @required
        needs: Needs

        @required
        roles: Ids
    }
}

/// Queue one of the bootloader's own calls to a provider process.
operation Invoke {
    input := {
        @required
        provider: Id

        @required
        service: Id

        @required
        operation: Id

        @required
        payload: Blob
    }

    output := {
        @required
        call: Id
    }
}

/// Return the encoded outcome of a finished call from Invoke once, or nothing while it runs.
operation Take {
    input := {
        @required
        call: Id
    }

    output := {
        outcome: Blob
    }
}

/// Give up a call from Invoke. It is CANCELLED if the provider never received it and UNKNOWN if it did.
operation Abandon {
    input := {
        @required
        call: Id
    }
}

/// Return the next call that waits for the loader, or nothing.
operation Receive {
    output := {
        asked: Asked
    }
}

/// Complete a call from Receive with an encoded outcome.
operation Answer {
    input := {
        @required
        call: Id

        @required
        outcome: Blob
    }
}

/// Pass a call to the Program role on to a fresh process, which ends with the call.
operation Forward {
    input := {
        @required
        call: Id

        @required
        process: Id
    }
}

/// Move every link from one provider to its successor, or to absent when it has none, so that new calls answer MISSING. BUSY while the old one holds an exclusive lease that a successor would need. The old one ends once its calls have drained.
operation Retarget {
    input := {
        @required
        from: Id

        @required
        to: Id
    }
}
