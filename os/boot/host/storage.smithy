$version: "2"

namespace os.storage

use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// The durable storage facility. The platform provides it, and policy names the roles that may use it.
service Storage {
    version: "0.4.1"
    operations: [
        Get
        Put
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Return the bytes last put under a key, or nothing if none were.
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
operation Put {
    input := {
        @required
        key: Id

        @required
        data: Blob
    }
}
