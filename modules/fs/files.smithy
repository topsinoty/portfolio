$version: "2"

namespace os.files

use os.types#ByteCount
use os.types#Entries
use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// The single file interface shared by every consumer. A path is resolved from the caller's working directory. Every operation is refused with DENIED above the root and where policy does not allow the caller.
service Files {
    version: "0.5.0"
    operations: [
        Read
        Write
        Stat
        List
        Chdir
        Checkpoint
        Restore
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Return a snapshot of the file contents. Refused with MISSING for a path that does not exist and INVALID for a directory.
@readonly
operation Read {
    input := {
        @required
        path: Id
    }

    output := {
        @required
        data: Blob
    }
}

/// Atomically create or replace a file in an existing directory. Refused with CONFLICT when the path is a directory, MISSING when its parent does not exist and INVALID when its parent is a file.
@idempotent
operation Write {
    input := {
        @required
        path: Id

        @required
        data: Blob
    }
}

/// Inspect type and byte length. Directories report zero. Refused with MISSING for a path that does not exist.
@readonly
operation Stat {
    input := {
        @required
        path: Id
    }

    output := {
        @required
        directory: Boolean

        @required
        size: ByteCount
    }
}

/// List immediate children sorted by name. Refused with MISSING for a path that does not exist and INVALID for a file.
@readonly
operation List {
    input := {
        @required
        path: Id
    }

    output := {
        @required
        entries: Entries
    }
}

/// Set and return the canonical working directory of the caller. Refused with MISSING for a path that does not exist and INVALID for a file.
operation Chdir {
    input := {
        @required
        path: Id
    }

    output := {
        @required
        cwd: Id
    }
}

/// Retain a stable filesystem revision for a session commit. The same files always give the same revision.
@idempotent
operation Checkpoint {
    output := {
        @required
        revision: Id
    }
}

/// Restore a complete revision before releasing session clients. Refused with MISSING for an unknown revision and INVALID for a damaged one.
@idempotent
operation Restore {
    input := {
        @required
        revision: Id
    }
}
