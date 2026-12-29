$version: "2"

namespace os.catalog

use os.types#Contract
use os.types#Contracts
use os.types#Interrupted
use os.types#Rejected

/// Read-only contract distribution through an ordinary service.
service Catalog {
    version: "0.4.0"
    operations: [
        List
        Get
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// List visible releases independently of running providers.
operation List {
    output := {
        @required
        contracts: Contracts
    }
}

/// Return the exact bytes matching the trusted pin.
operation Get {
    input := {
        @required
        contract: Contract
    }

    output := {
        @required
        bundle: Blob
    }
}
