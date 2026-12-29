$version: "2"

namespace os.supervisor

use os.types#Amount
use os.types#Contract
use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// Ordinary service that observes progress and requests controlled recovery.
service Supervisor {
    version: "0.4.1"
    operations: [
        Watch
        Progress
        Unwatch
        Investigate
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Begin monitoring the authorized target. The deadline is interval ticks after the kernel accepted the call. A role the target serves is required again after the target is stopped and cleaned up.
operation Watch {
    input := {
        @required
        process: Id

        @required
        interval: Amount

        role: Contract
    }

    output := {
        @required
        watch: Id
    }
}

/// Renew the calling target’s progress deadline.
operation Progress {
    input := {
        @required
        watch: Id
    }
}

/// End observation.
operation Unwatch {
    input := {
        @required
        watch: Id
    }
}

/// Investigate every watch whose deadline the call's accepted tick has reached: inspect the target, stop a live one, confirm its end, require its role again within the restart bound and report it once to the system journal.
operation Investigate {}
