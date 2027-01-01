"""Write os/share, what the site serves as the system, and the host's schemas.

os/share holds profile.toml and types.smithy, and contracts/, the remote of the contracts the host owns, which oscli
publishes from os/boot and which Git keeps as the record of every version. model.json is for the docs only."""

import hashlib
import json
import shutil
import subprocess
from pathlib import Path

import model
import schemas

OUT = Path("os/share")
SCHEMAS = Path("build/contracts")
PROFILE = Path("os/etc/profile.toml")
HOST = Path("os/boot")
TYPES = HOST / "contracts/types.smithy"


def main():
    shapes = model.agreed()
    types = TYPES.read_bytes()
    pin = f"pin = 'sha256:{hashlib.sha256(types).hexdigest()}'\n"
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / TYPES.name).write_bytes(types)
    (OUT / PROFILE.name).write_text(PROFILE.read_text() + pin)
    (OUT / "model.json").write_text(json.dumps(shapes, sort_keys=True, indent=2, ensure_ascii=False) + "\n")
    subprocess.run(["oscli", "publish", "../share"], cwd=HOST, check=True)
    shutil.rmtree(SCHEMAS, ignore_errors=True)
    SCHEMAS.mkdir(parents=True)
    for name, data in schemas.files(shapes):
        (SCHEMAS / name).write_bytes(data)


if __name__ == "__main__":
    main()
