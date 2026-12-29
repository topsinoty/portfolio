"""Refuse a contract that changed without a new version, and a module built from another text of one."""

import json
import sys
from pathlib import Path

PINS = Path("scripts/contracts/pins.json")


def keep(catalog):
    known = json.loads(PINS.read_text())
    found = {f"{entry['service']}@{entry['version']}": entry["pin"] for entry in catalog}
    changed = [name for name in found if known.get(name, found[name]) != found[name]]
    if changed:
        sys.exit(f"Changed without a new version: {', '.join(changed)}. If it was never released, delete its line in {PINS}.")
    PINS.write_text(json.dumps(known | found, indent=2, sort_keys=True) + "\n")


def match(files):
    used = sorted(Path("build/modules").glob("*/wit/deps/*.wit"))
    other = [str(path) for path in used if path.name != "types.wit" and files.get(f"wit/deps/{path.name}") != path.read_bytes()]
    if other:
        sys.exit(f"Built from a contract that differs from the one here: {', '.join(other)}")
