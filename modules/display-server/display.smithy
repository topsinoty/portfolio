$version: "2"

namespace os.display

use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Terminals
use os.types#Windows

/// Only the display provider may write to presentation facilities. Refused with DENIED for a caller that policy does not allow.
service Display {
    version: "0.5.0"
    operations: [
        Present
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Present one consistent frame in supplied back-to-front order. Refused with INVALID for a repeated window key, a terminal or a focus without its window, and two terminals of one window.
@idempotent
operation Present {
    input := {
        @required
        windows: Windows

        @required
        terminals: Terminals

        focused: Id
    }
}
