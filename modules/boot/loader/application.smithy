$version: "2"

namespace os.application

use os.types#Interrupted
use os.types#Outcome
use os.types#ProcessId
use os.types#Reason
use os.types#Rejected

/// What a program with a window serves. Each window has its own process. The loader passes every call on and waits for none, so an application shows a problem in its window instead of refusing.
service Application {
    version: "0.6.0"
    operations: [
        Show
        Input
        Finish
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Draw for the first time. The window is open, and Display.Recall returns what it last showed.
@idempotent
operation Show {}

/// Take the text of the window's field, as typed so far or as entered.
operation Input {
    input := {
        @required
        text: String

        @required
        entered: Boolean
    }
}

/// Take the result of a program this process launched: its exit code and text, the reason it was refused or how it was interrupted.
operation Finish {
    input := {
        @required
        process: ProcessId

        code: Integer

        text: String

        reason: Reason

        outcome: Outcome
    }
}
