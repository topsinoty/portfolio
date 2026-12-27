$version: "2"
namespace os.boot

use os.types#Id
use os.types#Interrupted
use os.types#Plan
use os.types#Rejected

/// Controller retained for orderly shutdown and recovery.
service Boot {
    version: "0.4.0"
    operations: [
        Start
        Shutdown
    ]
    errors: [Rejected, Interrupted]
}

/// Return only after every required role has exactly one ready provider.
operation Start {
    input := {
        @required
        plan: Plan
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
