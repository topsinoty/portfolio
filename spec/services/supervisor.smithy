$version: "2"
namespace os.supervisor

use os.types#Amount
use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// Ordinary service that observes progress and requests controlled recovery.
service Supervisor {
    version: "0.4.0"
    operations: [
        Watch
        Progress
        Unwatch
    ]
    errors: [Rejected, Interrupted]
}

/// Begin monitoring the authorized target.
operation Watch {
    input := {
        @required
        process: Id
        @required
        interval: Amount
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
