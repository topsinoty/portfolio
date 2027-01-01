$version: "2"

namespace os.storage

use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Rejected

/// The durable storage facility. The platform provides it, and policy names the roles that may use it.
service Storage {
    version: "0.5.0"
    operations: [
        Get
        Put
        List
        Delete
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Return the bytes last put under a key, or nothing if none were.
@readonly
operation Get {
    input := {
        @required
        key: Id
    }

    output := {
        data: Blob
    }
}

/// Durably replace the bytes under a key. A reload observes all of them or the previous bytes.
@idempotent
operation Put {
    input := {
        @required
        key: Id

        @required
        data: Blob
    }
}

/// Return every key that starts with the prefix, in order.
@readonly
operation List {
    input := {
        @required
        prefix: Id
    }

    output := {
        @required
        keys: Ids
    }
}

/// Durably remove a key with its bytes. A key that holds nothing changes nothing.
@idempotent
operation Delete {
    input := {
        @required
        key: Id
    }
}
