"""Write the host's remote in os/boot/site, the model the docs read, and the host's schemas.

The remote holds the host's profile with the pin of its types, the types, and contracts/, which oscli publishes and Git
keeps as the record of every version."""

import hashlib
import json
import shutil
import subprocess
from pathlib import Path

import model
import schemas

HOST = Path("os/boot")
OUT = HOST / "site"
PROFILE = HOST / "profile.toml"
TYPES = HOST / "contracts/types.smithy"
SCHEMAS = Path("build/contracts")
MODEL = Path("build/model.json")


def main():
    shapes = model.agreed()
    types = TYPES.read_bytes()
    pin = f"pin = 'sha256:{hashlib.sha256(types).hexdigest()}'\n"
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / TYPES.name).write_bytes(types)
    (OUT / PROFILE.name).write_text(PROFILE.read_text() + pin)
    MODEL.parent.mkdir(exist_ok=True)
    MODEL.write_text(json.dumps(shapes, sort_keys=True, indent=2, ensure_ascii=False) + "\n")
    subprocess.run(["oscli", "publish", OUT.name], cwd=HOST, check=True)
    shutil.rmtree(SCHEMAS, ignore_errors=True)
    SCHEMAS.mkdir(parents=True)
    for name, data in schemas.files(shapes):
        (SCHEMAS / name).write_bytes(data)


if __name__ == "__main__":
    main()
