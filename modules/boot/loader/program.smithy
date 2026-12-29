$version: "2"

namespace os.program

use os.types#Arguments
use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// Optional typed command entry for utilities and applications.
service Program {
    version: "0.4.1"
    operations: [
        Run
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Run one command of the program with this manifest name and return its exit status.
operation Run {
    input := {
        @required
        program: Id

        @required
        arguments: Arguments
    }

    output := {
        @required
        code: Integer
    }
}
