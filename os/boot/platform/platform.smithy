$version: "2"

namespace os.platform

use os.types#Amount
use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Limits
use os.types#Rejected
use os.types#ThreadId

/// Host facilities used by trusted system components only. An operation on a domain is refused with MISSING when the domain is unknown, UNSUPPORTED when it cannot do what is asked, and CLOSED when it does not answer within the transition bound, which stops it.
service Platform {
    version: "0.6.0"
    operations: [
        Probe
        Now
        Prepare
        Dispatch
        Receive
        Transfer
        Discard
        Access
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Report supported execution profiles and named facilities.
@readonly
operation Probe {
    output := {
        @required
        profiles: Ids

        @required
        facilities: Ids

        @required
        bounds: Bounds
    }
}

/// Read monotonic time in profile units.
@readonly
operation Now {
    output := {
        @required
        tick: Tick
    }
}

/// Reserve a stopped private domain for one process. The bundles are the contracts its artifact introduced, which the platform needs to convert its calls. Refused with UNSUPPORTED for another execution profile or an image the platform cannot load.
operation Prepare {
    input := {
        @required
        profile: Id

        @required
        image: Blob

        @required
        bundles: Bundles
    }

    output := {
        @required
        domain: Id
    }
}

/// Run until a trap, yield, exit, fault or budget expiry. The budget recovers control from a program that never yields, and the thread keeps its state.
operation Dispatch {
    input := {
        @required
        domain: Id

        @required
        thread: ThreadId

        @required
        budget: Amount
    }

    output := {
        @required
        cause: Cause

        exitCode: Integer
    }
}

/// Read what a thread left at its last return: after TRAP the invocation it submitted, after EXIT its encoded result.
@readonly
operation Receive {
    input := {
        @required
        domain: Id

        @required
        thread: ThreadId
    }

    output := {
        alias: Id

        operation: Id

        @required
        payload: Blob
    }
}

/// Hand a stopped thread its entry and encoded arguments, or a trapped thread the encoded outcome of its invocation.
operation Transfer {
    input := {
        @required
        domain: Id

        @required
        thread: ThreadId

        entry: Id

        @required
        payload: Blob
    }
}

/// Reclaim the stopped domain and its leases. A domain that is already gone changes nothing.
@idempotent
operation Discard {
    input := {
        @required
        domain: Id
    }
}

/// Perform one operation of a facility for the kernel and return its encoded outcome. Only the kernel calls it, for a process whose link names the facility. Refused with CLOSED for a facility the platform does not have. UNKNOWN when the facility fails or does not answer within the transition bound.
operation Access {
    input := {
        @required
        facility: Id

        @required
        operation: Id

        @required
        payload: Blob
    }

    output := {
        @required
        payload: Blob
    }
}

@range(min: 0)
long Tick

enum Cause {
    YIELD
    TRAP
    EXPIRED
    EXIT
    FAULT
}

structure Bounds {
    @required
    ticksPerSecond: Amount

    @required
    interruptTicks: Amount

    @required
    transitionTicks: Amount

    @required
    maxPayloadBytes: Amount

    @required
    limits: Limits
}

list Bundles {
    member: Blob
}
