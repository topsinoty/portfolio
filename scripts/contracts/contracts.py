"""Generate everything built from the contracts into os/share, and refuse a contract changed under a pinned version."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory

import bindings
import model
import pins
import schemas
from topsi import folder, release

OUT = Path("os/share")
SCHEMAS = Path("build/contracts")
PROFILE = Path("os/etc/profile.toml")


def main():
    shapes = model.agreed()
    files, catalog = release.files(shapes)
    pins.keep(catalog)
    files["model.json"] = release.canonical(shapes)
    files["names.json"] = release.canonical(release.names(shapes))
    files["catalog.json"] = json.dumps(catalog, indent=2).encode() + b"\n"
    files["wit/worlds.wit"] = bindings.worlds(catalog).encode()
    files |= {f"smithy/{path.name}": path.read_bytes() for path in model.sources()}
    with TemporaryDirectory() as scratch:
        built = Path(scratch)
        folder.match(built / "contracts", files)
        bindings.write(built / "contracts/wit", built / "go")
        (built / PROFILE.name).write_bytes(PROFILE.read_bytes())
        folder.match(OUT, folder.read(built))
    folder.match(SCHEMAS, dict(schemas.files(shapes)))


if __name__ == "__main__":
    main()
