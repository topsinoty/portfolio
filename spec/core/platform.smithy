$version: "2"
namespace os.platform

use os.types#Amount
use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Rejected
use os.types#Tick

/// Host facilities used by trusted system components only.
service Platform {
    version: "0.4.0"
    operations: [
        Probe
        Now
        Prepare
        Dispatch
        Interrupt
        Discard
    ]
    errors: [Rejected, Interrupted]
}

/// Report supported execution profiles and named facilities.
operation Probe {
    output := {
        @required
        profiles: Ids
        @required
        facilities: Ids
        @required
        bounds: os.types#Bounds
    }
}

/// Read monotonic time in profile units.
operation Now {
    output := {
        @required
        tick: Tick
    }
}

/// Reserve a stopped private domain for one process.
operation Prepare {
    input := {
        @required
        profile: Id
        @required
        image: Blob
    }
    output := {
        @required
        domain: Id
    }
}

/// Run until a trap, yield, exit, fault or budget expiry.
operation Dispatch {
    input := {
        @required
        domain: Id
        @required
        thread: Id
        @required
        budget: Amount
    }
    output := {
        @required
        cause: os.types#Cause
        exitCode: Integer
    }
}

/// Recover control even if the program refuses to yield.
operation Interrupt {
    input := {
        @required
        domain: Id
    }
}

/// Reclaim the stopped domain and its leases.
operation Discard {
    input := {
        @required
        domain: Id
    }
}
