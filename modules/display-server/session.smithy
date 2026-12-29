$version: "2"

namespace os.session

use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Snapshot

/// The desktop profile owns exactly one committed session.
service Session {
    version: "0.4.1"
    operations: [
        Save
        Restore
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Commit a complete revision and the matching file checkpoint, and return the committed revision. A snapshot names the revision it was made from. One that is no longer the last committed is CONFLICT, and an empty one replaces whatever is committed.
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

/// Return the last committed revision or an empty result on first use.
operation Restore {
    output := {
        snapshot: Snapshot
    }
}
