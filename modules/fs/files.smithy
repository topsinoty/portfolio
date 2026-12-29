$version: "2"

namespace os.files

use os.types#ByteCount
use os.types#Entries
use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// The single file interface shared by every consumer.
service Files {
    version: "0.4.0"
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

/// Return a snapshot of the file contents.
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

/// Atomically create or replace a file in an existing directory.
operation Write {
    input := {
        @required
        path: Id

        @required
        data: Blob
    }
}

/// Inspect type and byte length. Directories report zero.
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

/// List immediate children sorted by name.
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

/// Set and return the canonical working directory of the caller.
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

/// Retain a stable filesystem revision for a session commit.
operation Checkpoint {
    output := {
        @required
        revision: Id
    }
}

/// Restore a complete revision before releasing session clients.
operation Restore {
    input := {
        @required
        revision: Id
    }
}
