$version: "2"

namespace demo.tally

use os.types#Interrupted
use os.types#Rejected

/// A running total that every app shares.
service Tally {
    version: "0.1.0"
    operations: [
        Add
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Add an amount and return the new total.
operation Add {
    input := {
        @required
        amount: Integer
    }

    output := {
        @required
        total: Integer
    }
}
