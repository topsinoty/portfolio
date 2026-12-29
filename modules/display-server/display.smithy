$version: "2"

namespace os.display

use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Terminals
use os.types#Windows

/// Only the display provider may write to presentation facilities.
service Display {
    version: "0.4.0"
    operations: [
        Present
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Present one consistent frame in supplied back-to-front order.
operation Present {
    input := {
        @required
        windows: Windows

        @required
        terminals: Terminals

        focused: Id
    }
}
