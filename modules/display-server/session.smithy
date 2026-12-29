$version: "2"

namespace os.session

use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Snapshot

/// The desktop profile owns exactly one committed session. Every operation is refused with DENIED for a caller that policy does not allow.
service Session {
    version: "0.5.0"
    operations: [
        Save
        Restore
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Commit a complete revision and the matching file checkpoint, and return the committed revision. A snapshot names the revision it was made from, and an empty one replaces whatever is committed. Refused with CONFLICT when that revision is no longer the last committed, and INVALID for a snapshot that Display.Present would refuse.
operation Save {
    input := {
        @required
        snapshot: Snapshot
    }

    output := {
        @required
        revision: Id
    }
}

/// Restore the files of the last committed revision and return it, or nothing on first use. Refused with INVALID when the stored revision is damaged.
@idempotent
operation Restore {
    output := {
        snapshot: Snapshot
    }
}
