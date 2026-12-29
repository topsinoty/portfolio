$version: "2"

namespace os.displaymanager

use os.types#Amount
use os.types#Contract
use os.types#Id
use os.types#Interrupted
use os.types#Outcome
use os.types#Reason
use os.types#Rejected

/// The required desktop role that coordinates presentation. Every change it accepts is committed and then presented.
service DisplayManager {
    version: "0.4.3"
    operations: [
        OpenDesktop
        Open
        Place
        Minimize
        Focus
        Close
        Draft
        Submit
        Finish
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Restore the session before publishing the first frame.
operation OpenDesktop {}

/// Open a focused window on top for a role, with a terminal when asked, and return its fresh stable key.
operation Open {
    input := {
        @required
        role: Contract

        @required
        terminal: Boolean
    }

    output := {
        @required
        key: Id
    }
}

/// Move and resize a window.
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
operation Minimize {
    input := {
        @required
        key: Id

        @required
        minimized: Boolean
    }
}

/// Raise a window to the top and focus it, restoring it if minimized.
operation Focus {
    input := {
        @required
        key: Id
    }
}

/// Close a window and its terminal, and stop the program its terminal runs.
operation Close {
    input := {
        @required
        key: Id
    }
}

/// Replace the input draft of a window's terminal.
operation Draft {
    input := {
        @required
        key: Id

        @required
        input: String
    }
}

/// Run the input draft of a window's terminal as one command of the Program role, its first word naming the program and the rest, in order, its arguments. Append the command to the transcript, with its refusal if it could not start, clear the draft and return without waiting for the program to end. A terminal whose program still runs is BUSY.
operation Submit {
    input := {
        @required
        key: Id
    }
}

/// Append the result of a launched program to the transcript of the terminal that started it: its exit code, the reason it was refused or how it was interrupted. Only the bootloader calls it. A program whose window is gone changes nothing.
operation Finish {
    input := {
        @required
        process: Id

        code: Integer

        reason: Reason

        outcome: Outcome
    }
}
