$version: "2"

namespace example.counter

use os.types#Interrupted
use os.types#Rejected

/// A count that every app on the OS shares.
service Counter {
    version: "0.1.0"
    operations: [
        Get
        Set
        Add
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Return the count.
@readonly
operation Get {
    output := {
        @required
        count: Integer
    }
}

/// Make the count a value and return it.
@idempotent
operation Set {
    input := {
        @required
        value: Integer
    }

    output := {
        @required
        count: Integer
    }
}

/// Add an amount to the count and return it.
operation Add {
    input := {
        @required
        amount: Integer
    }

    output := {
        @required
        count: Integer
    }
}
