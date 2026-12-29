$version: "2"

namespace os.policy

use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Rejected
use os.types#Rules

/// Decides what a policy allows. It holds nothing and calls nothing, so a module can carry its provider inside itself.
service Policy {
    version: "0.5.0"
    operations: [
        Check
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Succeed when a rule names the action, one of the roles, and the target or a path above it. Refused with DENIED otherwise. A rule that lacks a part allows nothing.
@readonly
operation Check {
    input := {
        @required
        rules: Rules

        @required
        roles: Ids

        @required
        target: Id

        @required
        action: Id
    }
}
