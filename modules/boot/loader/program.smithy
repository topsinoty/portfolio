$version: "2"

namespace os.program

use os.types#Arguments
use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// Optional typed command entry for utilities and applications.
service Program {
    version: "0.5.0"
    operations: [
        Run
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Run one command of the program with this manifest name and return its exit code: 0 when it did what was asked, 2 when its arguments are wrong, and otherwise another code, 1 unless the program documents more. Refused with MISSING when no staged program has the name and CONFLICT when several do.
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
