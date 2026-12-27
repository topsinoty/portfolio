$version: "2"
namespace os.displaymanager

use os.types#Interrupted
use os.types#Rejected

/// The required desktop role that coordinates presentation.
service DisplayManager {
    version: "0.4.0"
    operations: [
        OpenDesktop
    ]
    errors: [Rejected, Interrupted]
}

/// Restore the session before publishing the first frame.
operation OpenDesktop {
}
