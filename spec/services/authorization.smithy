$version: "2"
namespace os.authorization

use os.types#Id
use os.types#Interrupted
use os.types#Rejected
use os.types#Right

/// An ordinary policy service requesting runtime grants from the kernel.
service Authorization {
    version: "0.4.0"
    operations: [
        Request
        Withdraw
    ]
    errors: [Rejected, Interrupted]
}

/// Decide an access request and return a grant only when approved.
operation Request {
    input := {
        @required
        right: Right
    }
    output := {
        @required
        allowed: Boolean
        grant: Id
    }
}

/// Withdraw a previously authorized right.
operation Withdraw {
    input := {
        @required
        grant: Id
    }
}
