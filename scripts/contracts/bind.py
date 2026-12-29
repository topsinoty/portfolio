"""Write the Go of each given repository from the Smithy files in its contracts/: bindings/ for a module, go/types for topsi-lib."""

import shutil
import sys
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

import bindings
import contracts
import folder
import model


def bind(module):
    files, catalog = contracts.generate(model.held(module / "contracts"))
    [declared] = [path for path in (module / "manifest.toml", module / "world.toml") if path.exists()]
    write(files, bindings.world("module", tomllib.loads(declared.read_text()), catalog), module / "bindings")


def types(library):
    files, _ = contracts.generate(model.held(library / "contracts"))
    write(files, f"world module {{\n    import {bindings.SHARED};\n}}\n", library / "go", "types")


def write(files, world, out, only=""):
    files["wit/worlds.wit"] = f"package module:worlds;\n\n{world}".encode()
    with TemporaryDirectory() as scratch:
        built = Path(scratch)
        folder.match(built / "contracts", files)
        bindings.generate(built / "contracts/wit", "module", built / "go")
        if not only:
            shutil.rmtree(built / "go/types")
        folder.match(out / only, folder.read(built / "go" / only))


if __name__ == "__main__":
    for path in map(Path, sys.argv[1:]):
        types(path) if (path / "go/types").is_dir() else bind(path)
