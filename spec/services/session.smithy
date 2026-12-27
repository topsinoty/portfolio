$version: "2"
namespace os.session

use os.types#Interrupted
use os.types#Rejected
use os.types#Snapshot

/// The desktop profile owns exactly one committed session.
service Session {
    version: "0.4.0"
    operations: [
        Save
        Restore
    ]
    errors: [Rejected, Interrupted]
}

/// Commit a complete revision and the matching file checkpoint.
operation Save {
    input := {
        @required
        snapshot: Snapshot
    }
}

/// Return the last committed revision or an empty result on first use.
operation Restore {
    output := {
        snapshot: Snapshot
    }
}
