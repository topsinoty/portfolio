"""Generate everything built from the contracts into os/share.

os/share is what the site serves as the system: profile.toml and types.smithy; contracts/, the remote of the contracts
the host owns, which oscli publishes from os/boot and which Git keeps as the record of every version; and codec/, every contract's bundle, which the host reads calls with.
wit/ and model.json are for the build only."""

import hashlib
import json
import subprocess
from pathlib import Path

import model
import schemas
from topsi import folder, release, wit

OUT = Path("os/share")
SCHEMAS = Path("build/contracts")
PROFILE = Path("os/etc/profile.toml")
HOST = Path("os/boot")
TYPES = HOST / "contracts/types.smithy"


def main():
    shapes = model.agreed()
    found, catalog = release.files(shapes)
    files = {f"codec/{path}" if path.startswith("bundles/") else path: data for path, data in found.items()}
    files["model.json"] = release.canonical(shapes)
    files["codec/names.json"] = release.canonical(release.names(shapes))
    files["codec/catalog.json"] = listed(catalog)
    files |= {f"contracts/{path}": data for path, data in folder.read(OUT / "contracts").items()}
    types = TYPES.read_bytes()
    files["types.smithy"] = types
    files[PROFILE.name] = PROFILE.read_bytes() + pinned(types)
    folder.match(OUT, files)
    subprocess.run(["oscli", "publish", "../share"], cwd=HOST, check=True)
    folder.match(SCHEMAS, dict(schemas.files(shapes)))


def listed(catalog):
    return json.dumps(catalog, indent=2).encode() + b"\n"


def pinned(types):
    pin = f"sha256:{hashlib.sha256(types).hexdigest()}"
    return f"\n[types]\nversion = '{wit.TYPES}'\npin = '{pin}'\n".encode()


if __name__ == "__main__":
    main()
