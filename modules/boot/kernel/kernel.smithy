$version: "2"

namespace os.kernel

use os.types#Amount
use os.types#Contract
use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Limits
use os.types#ModuleId
use os.types#Needs
use os.types#ProcessId
use os.types#Rejected

/// Privileged mechanisms for isolation, authority, communication and accounting. Every operation but Initialize is refused with CLOSED without a live epoch.
service Kernel {
    version: "0.6.0"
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

/// Establish epoch state, the trusted loader context and the capacity the profile declares. Refused with CONFLICT while an epoch is live.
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

/// Reserve capacity atomically within the process limit. Refused with MISSING for an unknown process, CLOSED for an ended one, DENIED for another process's account, INVALID for more than one of a resource other than memory, EXHAUSTED above a limit and BUSY while another process holds that resource.
operation Reserve {
    input := {
        @required
        process: ProcessId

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

/// Invalidate the lease and restore capacity. Refused with CLOSED for a lease that is not held and DENIED for another process's lease.
operation Release {
    input := {
        @required
        lease: Id
    }
}

/// Apply a policy-approved right to the exact subject in this epoch. Refused with MISSING for a subject that is not live, and DENIED for a right its manifest does not declare as a need, for a caller that grants to itself and for a caller that grants the kernel.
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

/// Invalidate the grant and dependent bindings before returning. Refused with MISSING for an unknown grant and DENIED for a caller that revokes its own.
operation Revoke {
    input := {
        @required
        grant: Id
    }
}

/// Connect an authorized typed import to the matching export. When a provider process ends, the links of its surviving consumers become absent. Refused with MISSING when the consumer or the provider is not live and CONFLICT for an alias that is already linked.
operation Link {
    input := {
        @required
        consumer: ProcessId

        @required
        provider: Provider

        @required
        alias: Id

        @required
        contract: Contract
    }
}

/// Close that route and resolve outstanding calls. Refused with MISSING for a route that does not exist.
operation Unlink {
    input := {
        @required
        consumer: ProcessId

        @required
        alias: Id
    }
}

/// Reclaim all remaining kernel state. Refused with CLOSED for any other epoch.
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

/// A call that waits for the loader, with the process that made it and its encoded arguments.
structure Asked {
    @required
    call: Id

    @required
    caller: ProcessId

    @required
    service: Id

    @required
    operation: Id

    @required
    payload: Blob
}

/// Hold a verified image, its limits, needs and roles, so that Process.Spawn can start it. A module staged again replaces the earlier entry.
@idempotent
operation Stage {
    input := {
        @required
        module: ModuleId

        @required
        image: Image

        @required
        limits: Limits

        @required
        needs: Needs

        @required
        roles: Ids
    }
}

/// Queue one of the bootloader's own calls to a provider process. Refused with MISSING for an unknown provider, CLOSED for an ended one and EXHAUSTED for a payload above the limit or without a thread left to serve it.
operation Invoke {
    input := {
        @required
        provider: ProcessId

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

/// Give up a call from Invoke. It is CANCELLED if the provider never received it and UNKNOWN if it did. TIMEOUT for a call that is unknown, finished or already given up.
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

/// Complete a call from Receive with an encoded outcome. Refused with MISSING for a call that does not wait.
operation Answer {
    input := {
        @required
        call: Id

        @required
        outcome: Blob
    }
}

/// Pass a call to the Program role on to a fresh process, which ends with the call. Refused with MISSING for a call that does not wait or an unknown process, and CLOSED for an ended process.
operation Forward {
    input := {
        @required
        call: Id

        @required
        process: ProcessId
    }
}

/// Move every link from one provider to its successor. Without one the links become absent. The old one ends once its calls have drained. Refused with MISSING when either process is not live and BUSY while the old one holds an exclusive resource that a successor would need.
operation Retarget {
    input := {
        @required
        from: ProcessId

        to: ProcessId
    }
}

structure Right {
    @required
    subject: ProcessId

    @required
    target: Id

    @required
    action: Id
}

/// What answers the calls of a link.
union Provider {
    /// A live process.
    process: ProcessId

    /// The kernel answers itself.
    kernel: Unit

    /// The kernel hands the call to the loader through Receive.
    loader: Unit

    /// The kernel forwards the call to the facility the contract names.
    platform: Unit

    /// The kernel hands the call to the loader, which starts the program it names.
    programs: Unit

    /// Nothing does. An authorized call answers MISSING.
    absent: Unit
}

/// What the platform makes a domain from.
structure Image {
    @required
    profile: Id

    @required
    contents: Blob

    @required
    bundles: Bundles
}

/// The bundle of each contract the module's artifact introduced (C04).
list Bundles {
    member: Blob
}
