"""Read every contract the system carries as one model, from the bundle of each."""

import json
from pathlib import Path


def agreed():
    bundles = [json.loads(path.read_text()) for path in Path("os/srv/modules/os/codec/bundles").glob("*.json")]
    return dict(sorted({key: shape for bundle in bundles for key, shape in bundle["shapes"].items()}.items()))
