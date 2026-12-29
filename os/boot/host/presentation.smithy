$version: "2"

namespace os.presentation

use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Views

/// The presentation facility. The platform provides it, and policy names the roles that may use it.
service Presentation {
    version: "0.5.0"
    operations: [
        Show
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Replace what the user sees with one complete frame, in supplied back-to-front order.
@idempotent
operation Show {
    input := {
        @required
        views: Views

        focused: Id
    }
}
