$version: "2"

namespace os.packages

use os.types#InstanceId
use os.types#Interrupted
use os.types#Manifest
use os.types#ModuleId
use os.types#Rejected

/// Optional package manager implemented as an ordinary module. Every operation is refused with DENIED for a caller that policy does not allow.
service Packages {
    version: "0.5.0"
    operations: [
        Install
        ListInstalled
        Describe
        Start
        Remove
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Retain a verified complete artifact without execution. Refused as Loader.Inspect is.
@idempotent
operation Install {
    input := {
        @required
        artifact: Blob
    }

    output := {
        @required
        module: ModuleId
    }
}

/// Return installed IDs in lexical order.
@readonly
operation ListInstalled {
    output := {
        @required
        modules: ModuleIds
    }
}

/// Read an installed manifest. Refused with MISSING for a module that is not installed and INVALID when its retained bytes are damaged.
@readonly
operation Describe {
    input := {
        @required
        module: ModuleId
    }

    output := {
        @required
        manifest: Manifest
    }
}

/// Stage from retained bytes and request activation. Refused with MISSING for a module that is not installed, INVALID when its retained bytes are damaged, and as Loader.Load and Loader.Activate are.
@idempotent
operation Start {
    input := {
        @required
        module: ModuleId
    }

    output := {
        @required
        instance: InstanceId
    }
}

/// Release the inactive installation and unreferenced contents. Refused with MISSING for a module that is not installed and BUSY while an instance of it is active.
operation Remove {
    input := {
        @required
        module: ModuleId
    }
}

list ModuleIds {
    member: ModuleId
}
