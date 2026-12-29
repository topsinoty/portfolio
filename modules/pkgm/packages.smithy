$version: "2"

namespace os.packages

use os.types#Id
use os.types#Ids
use os.types#Interrupted
use os.types#Manifest
use os.types#Rejected

/// Optional package manager implemented as an ordinary module.
service Packages {
    version: "0.4.0"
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

/// Retain a verified complete artifact without execution.
operation Install {
    input := {
        @required
        artifact: Blob
    }

    output := {
        @required
        module: Id
    }
}

/// Return installed IDs in lexical order.
operation ListInstalled {
    output := {
        @required
        modules: Ids
    }
}

/// Read an installed manifest.
operation Describe {
    input := {
        @required
        module: Id
    }

    output := {
        @required
        manifest: Manifest
    }
}

/// Stage from retained bytes and request activation.
operation Start {
    input := {
        @required
        module: Id
    }

    output := {
        @required
        instance: Id
    }
}

/// Release the inactive installation and unreferenced contents.
operation Remove {
    input := {
        @required
        module: Id
    }
}
