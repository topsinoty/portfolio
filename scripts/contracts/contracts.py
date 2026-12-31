"""Generate everything built from the contracts into os/share, and refuse a contract changed under a pinned version."""

import hashlib
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bindings
import model
import pins
import schemas
from topsi import folder, release, wit

OUT = Path("os/share")
SCHEMAS = Path("build/contracts")
PROFILE = Path("os/etc/profile.toml")
TYPES = (Path("modules/boot/types.smithy"), Path("os/boot/host/types.smithy"))
HEADER = '$version: "2"\n\nnamespace os.types\n'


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
        types = shared_types()
        (built / "types.smithy").write_bytes(types)
        (built / PROFILE.name).write_bytes(PROFILE.read_bytes() + pinned(types))
        folder.match(OUT, folder.read(built))
    folder.match(SCHEMAS, dict(schemas.files(shapes)))


def shared_types():
    """One file of every os.types shape, for a system to serve beside its profile."""
    first, *rest = (path.read_text() for path in TYPES)
    if not all(text.startswith(HEADER) for text in rest):
        sys.exit(f"Each of {', '.join(map(str, TYPES))} must start with {HEADER!r}")
    return "".join([first, *(text.removeprefix(HEADER) for text in rest)]).encode()


def pinned(types):
    pin = f"sha256:{hashlib.sha256(types).hexdigest()}"
    return f"\n[types]\nversion = '{wit.TYPES}'\npin = '{pin}'\n".encode()


if __name__ == "__main__":
    main()
