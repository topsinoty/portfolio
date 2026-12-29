$version: "2"

namespace os.journal

use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// One system log for failures and lifecycle observations.
service Journal {
    version: "0.4.0"
    operations: [
        Record
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Append an observation stamped with authenticated origin and time.
operation Record {
    input := {
        @required
        category: Id

        @required
        detail: String
    }
}
