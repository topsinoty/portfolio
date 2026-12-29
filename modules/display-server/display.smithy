$version: "2"

namespace os.display

use os.types#Interrupted
use os.types#Rejected
use os.types#Surface

/// What an application draws through. The caller's process decides which window it draws in. Every operation is refused with DENIED for a caller that policy does not allow and MISSING for a process without a window.
service Display {
    version: "0.5.0"
    operations: [
        Draw
        Recall
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Replace what the caller's window holds, commit it with the session and show it. Nothing is shown when the commit is refused, and a commit that cannot be shown still stands.
@idempotent
operation Draw {
    input := {
        @required
        surface: Surface
    }
}

/// Return what the caller's window last held, or nothing for a new window.
@readonly
operation Recall {
    output := {
        surface: Surface
    }
}
