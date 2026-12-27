$version: "2"
namespace os.program

use os.types#Arguments
use os.types#Interrupted
use os.types#Rejected

/// Optional typed command entry for utilities and applications.
service Program {
    version: "0.4.0"
    operations: [
        Run
    ]
    errors: [Rejected, Interrupted]
}

/// Run one command and return its exit status.
operation Run {
    input := {
        @required
        arguments: Arguments
    }
    output := {
        @required
        code: Integer
    }
}
