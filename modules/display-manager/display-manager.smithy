$version: "2"

namespace os.displaymanager

use os.types#Amount
use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// The required desktop role that arranges windows. Every change it accepts is committed and shown. Every operation but OpenDesktop is refused with CLOSED before the desktop is open and MISSING for an unknown key.
service DisplayManager {
    version: "0.5.0"
    operations: [
        OpenDesktop
        Open
        Place
        Minimize
        Focus
        Close
        Input
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Restore the session before the first frame, and open the application of each window again. A window whose application is missing keeps what it held.
@idempotent
operation OpenDesktop {}

/// Open the application with this manifest name in a focused window on top, and return the window's fresh stable key. Refused as Loader.Open is.
operation Open {
    input := {
        @required
        application: Id
    }

    output := {
        @required
        key: Id
    }
}

/// Move and resize a window.
@idempotent
operation Place {
    input := {
        @required
        key: Id

        @required
        x: Integer

        @required
        y: Integer

        @required
        width: Amount

        @required
        height: Amount
    }
}

/// Minimize or restore a window. A minimized window loses focus.
@idempotent
operation Minimize {
    input := {
        @required
        key: Id

        @required
        minimized: Boolean
    }
}

/// Raise a window to the top and focus it, restoring it if minimized.
@idempotent
operation Focus {
    input := {
        @required
        key: Id
    }
}

/// Close a window and stop its application with every program that application launched.
operation Close {
    input := {
        @required
        key: Id
    }
}

/// Pass the text of a window's field to its application and return without waiting for it. An application that ended is opened again first. Refused as Loader.Input is, and when the application must be opened again, as Open is.
operation Input {
    input := {
        @required
        key: Id

        @required
        text: String

        @required
        entered: Boolean
    }
}
