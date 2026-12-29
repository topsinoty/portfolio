$version: "2"

namespace os.supervisor

use os.types#Amount
use os.types#Contract
use os.types#Id
use os.types#Interrupted
use os.types#ProcessId
use os.types#Rejected

/// Ordinary service that observes progress and requests controlled recovery.
service Supervisor {
    version: "0.5.0"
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

/// Begin monitoring the authorized target. The deadline is interval ticks after the kernel accepted the call. A role the target serves is required again after the target is stopped and cleaned up. Refused with DENIED for a process other than the caller or a role it does not fill, and INVALID for a deadline past the last tick.
operation Watch {
    input := {
        @required
        process: ProcessId

        @required
        interval: Amount

        role: Contract
    }

    output := {
        @required
        watch: Id
    }
}

/// Renew the calling target’s progress deadline. Refused with MISSING for an unknown watch, DENIED for another process's and INVALID for a deadline past the last tick.
operation Progress {
    input := {
        @required
        watch: Id
    }
}

/// End observation. Refused with MISSING for an unknown watch and DENIED for another process's.
operation Unwatch {
    input := {
        @required
        watch: Id
    }
}

/// Investigate every watch whose deadline the call's accepted tick has reached: inspect the target, stop a live one, confirm its end, require its role again within the restart bound and report it once to the system journal.
operation Investigate {}
