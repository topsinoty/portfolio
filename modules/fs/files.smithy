$version: "2"

namespace os.files

use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// Names a file or directory. The separator is "/" and every other character belongs to a name. A path that does not start with "/" is taken from the working directory of the caller. It is resolved by its text alone: empty and "." parts are dropped, and ".." drops the part before it, whether or not that part exists. The result is the canonical path, which policy and storage see.
@length(min: 1)
string Path

/// The pin of one complete set of files. It names their contents, not the moment they were kept.
@length(min: 1)
string Revision

/// The single file interface shared by every consumer. Every operation is refused with DENIED for a path above the root and where policy does not allow the caller the operation on the canonical path. Every operation except Restore is refused with INVALID while the stored files are damaged, and the damaged files stay as they are.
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
        path: Path
    }

    output := {
        @required
        data: Blob
    }
}

/// Atomically create or replace a file in an existing directory. After UNKNOWN the file holds all of the old or all of the new contents, and Read tells which. Refused with CONFLICT when the path is a directory, MISSING when its parent does not exist and INVALID when its parent is a file.
@idempotent
operation Write {
    input := {
        @required
        path: Path

        @required
        data: Blob
    }
}

/// Inspect type and byte length. Directories report zero. Refused with MISSING for a path that does not exist.
@readonly
operation Stat {
    input := {
        @required
        path: Path
    }

    output := {
        @required
        directory: Boolean

        @required
        size: ByteCount
    }
}

/// List immediate children in the order of the UTF-8 bytes of their names. Refused with MISSING for a path that does not exist and INVALID for a file.
@readonly
operation List {
    input := {
        @required
        path: Path
    }

    output := {
        @required
        entries: Entries
    }
}

/// Set and return the canonical working directory of the caller, which is "/" until it is set and is kept until the caller ends. The path "." returns it unchanged. Repeating a relative path moves again. Refused with MISSING for a path that does not exist and INVALID for a file.
operation Chdir {
    input := {
        @required
        path: Path
    }

    output := {
        @required
        cwd: Path
    }
}

/// Retain the current files as a revision for a session commit. The same files always give the same revision, and a retained revision never changes. Working directories are not part of it.
@idempotent
operation Checkpoint {
    output := {
        @required
        revision: Revision
    }
}

/// Replace all files by a complete revision before releasing session clients. Working directories stay, and a relative path from one that the revision does not hold is refused with MISSING. After UNKNOWN the files are all of the old or all of the revision. Refused with MISSING for an unknown revision and INVALID for a damaged one.
@idempotent
operation Restore {
    input := {
        @required
        revision: Revision
    }
}

structure FileEntry {
    @required
    name: Id

    @required
    directory: Boolean
}

list Entries {
    member: FileEntry
}

@range(min: 0)
long ByteCount
