$version: "2"

namespace os.network

use os.types#Id
use os.types#Interrupted
use os.types#Rejected

/// The download facility. The platform provides it, and policy names the roles that may use it. It reads and never sends anything of the visitor's.
service Network {
    version: "0.5.0"
    operations: [
        Open
        Read
    ]
    errors: [
        Rejected
        Interrupted
    ]
}

/// Begin to download the contents of an address and return at once. Nothing is known yet about whether the address answers. Refused with INVALID for text that is not an address.
operation Open {
    input := {
        @required
        address: String
    }

    output := {
        @required
        download: Id
    }
}

/// Return the bytes that arrived since the last Read, or none when nothing arrived within a short wait. Done is set with the last of them and ends the download. A download nobody reads for a while ends by itself. Refused with MISSING for an unknown or ended download and when the address does not answer with contents this page may read, and EXHAUSTED for contents larger than a payload may be.
operation Read {
    input := {
        @required
        download: Id
    }

    output := {
        @required
        data: Blob

        @required
        done: Boolean
    }
}
