$version: "2"

namespace os.session

use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Windows

/// The desktop profile owns exactly one committed session: the windows, what each one holds, and the matching files. Every operation is refused with DENIED for a caller that policy does not allow.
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

/// Commit the windows with the matching file checkpoint, show them back to front, and return the committed revision. A commit that cannot be shown still stands, and the next one shows it. What a window holds stays with its key, and goes when the key does. A snapshot names the revision it was made from, and an empty one replaces whatever is committed. Refused with CONFLICT when that revision is no longer the last committed, and INVALID for a repeated window key or a focus without its window.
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

/// Restore the files of the last committed revision and return its windows, or nothing on first use. Refused with INVALID when the stored revision is damaged.
@idempotent
operation Restore {
    output := {
        snapshot: Snapshot
    }
}

structure Snapshot {
    @required
    revision: String

    @required
    windows: Windows

    focused: Id
}
