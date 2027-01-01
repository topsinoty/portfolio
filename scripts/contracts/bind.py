"""Write go/types of topsi-lib from the Smithy files in its contracts/. A module writes its own bindings with go generate."""

import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bindings
import model
from topsi import folder, release


def types(library):
    files, _ = release.files(model.held(library / "contracts"))
    files["wit/worlds.wit"] = f"package module:worlds;\n\nworld module {{\n    import {bindings.SHARED};\n}}\n".encode()
    with TemporaryDirectory() as scratch:
        built = Path(scratch)
        folder.match(built / "contracts", files)
        bindings.generate(built / "contracts/wit", "module", built / "go")
        folder.match(library / "go/types", folder.read(built / "go/types"))


if __name__ == "__main__":
    types(Path(sys.argv[1]))
