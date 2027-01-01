$version: "2"

namespace os.program

use os.types#Arguments
use os.types#Interrupted
use os.types#Rejected

/// The entry of a module that runs, as main is: the kernel calls Run once when Process.Spawn starts a process of it.
service Program {
    version: "0.7.0"
    operations: [
        Run
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Do what the arguments ask and return the exit code with the text for whoever spawned the process, which may be empty. The code is 0 when it did what was asked, 2 when its arguments are wrong, and otherwise another code, 1 unless the program documents more. Process.Wait returns both.
operation Run {
    input := {
        @required
        arguments: Arguments
    }

    output := {
        @required
        code: Integer

        @required
        text: String
    }
}
