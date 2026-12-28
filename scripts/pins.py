"""C04, C07, V03: a contract never changes under a version that is already pinned."""

import json
import sys
from pathlib import Path

PINS = Path("modules/contracts/pins.json")


def keep(catalog):
    known = json.loads(PINS.read_text())
    found = {f"{entry['service']}@{entry['version']}": entry["pin"] for entry in catalog}
    changed = [name for name in found if known.get(name, found[name]) != found[name]]
    if changed:
        sys.exit(f"Changed without a new version: {', '.join(changed)}. If it was never released, delete its line in {PINS}.")
    if "--check" in sys.argv and found.keys() - known.keys():
        sys.exit(f"{PINS} is missing a contract, run scripts/contracts.py")
    PINS.write_text(json.dumps(known | found, indent=2, sort_keys=True) + "\n")
