"""Generate everything built from the contracts into os/share, and refuse a contract changed under a pinned version.

os/share is what the site serves as the system: profile.toml and types.smithy; contracts/, the remote of the contracts
the host owns, laid out as oscli publishes one; and codec/, every contract's bundle, which the host reads calls with.
wit/, model.json and go/ are for the build only."""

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
HOST = (Path("modules/boot"), Path("os/boot"))
HEADER = '$version: "2"\n\nnamespace os.types\n'


def main():
    shapes = model.agreed()
    found, catalog = release.files(shapes)
    pins.keep(catalog)
    files = {f"codec/{path}" if path.startswith("bundles/") else path: data for path, data in found.items()}
    files["model.json"] = release.canonical(shapes)
    files["codec/names.json"] = release.canonical(release.names(shapes))
    files["codec/catalog.json"] = listed(catalog)
    files["wit/worlds.wit"] = bindings.worlds(catalog).encode()
    files |= remote(catalog)
    with TemporaryDirectory() as scratch:
        built = Path(scratch)
        folder.match(built, files)
        bindings.write(built / "wit", built / "go")
        types = shared_types()
        (built / "types.smithy").write_bytes(types)
        (built / PROFILE.name).write_bytes(PROFILE.read_bytes() + pinned(types))
        folder.match(OUT, folder.read(built))
    folder.match(SCHEMAS, dict(schemas.files(shapes)))


def remote(catalog):
    """The contracts the host owns, as a remote serves them: each Smithy file named with its version, and a catalog."""
    owned = {path.stem: path for path in model.sources() if any(path.is_relative_to(host) for host in HOST)}
    served = [entry for entry in catalog if release.stem(entry) in owned]
    files = {f"contracts/smithy/{release.stem(e)}@{e['version']}.smithy": owned[release.stem(e)].read_bytes() for e in served}
    return files | {"contracts/catalog.json": listed(served)}


def listed(catalog):
    return json.dumps(catalog, indent=2).encode() + b"\n"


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
