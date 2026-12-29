"""Write one WIT world for the bootloader, each fetched module and each example, and Go bindings of a world."""

import json
import os
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

from topsi import wit
from topsi.folder import read
from topsi.manifest import world

BOOT = Path("modules/boot")
MODULE = "topsinoty.com/os/share/contracts"
TYPES = "github.com/topsinoty/topsi-lib/go"
LIBRARY = "0.1.0"
SHARED = f"os:types/types@{wit.TYPES}"
GO_MOD = f"module {MODULE}\n\ngo 1.27.5\n\nrequire (\n\t{TYPES} v{LIBRARY}\n\tgo.bytecodealliance.org/cm v0.3.0\n)\n"


def declared():
    for path in [BOOT / "world.toml", *sorted(Path("build/modules").glob("*/*.toml"))]:
        yield path.parent.name, tomllib.loads(path.read_text())
    for path in sorted(Path("docs/examples").glob("*/*/manifest.toml")):
        yield f"{path.parent.parent.name}-{path.parent.name}", tomllib.loads(path.read_text())


def worlds(catalog):
    return "\n".join(["package module:worlds;", "", *(world(name, described, catalog) for name, described in declared())])


def generate(source, name, out):
    with TemporaryDirectory() as scratch:
        command = ["wit-bindgen-go", "generate", "--out", scratch, "--package-root", "generated", "--world", f"module:worlds/{name}"]
        subprocess.run([*command, str(source)], check=True, capture_output=True)
        for folder in Path(scratch, "os").iterdir():
            shutil.copytree(folder / folder.name, out / folder.name)
    for path in out.rglob("*.go"):
        path.write_text(path.read_text().replace('"generated/os/types/types"', f'"{TYPES}/types"'))


def released():
    alone = {**os.environ, "GOWORK": "off"}
    download = ["go", "mod", "download", "-json", f"{TYPES}@v{LIBRARY}"]
    done = subprocess.run(download, check=True, capture_output=True, text=True, env=alone)
    return Path(json.loads(done.stdout)["Dir"], "types")


def write(source, bindings):
    provided = {reference.split("#")[0].split(".")[1] for reference in tomllib.loads((BOOT / "world.toml").read_text())["exports"]}
    with TemporaryDirectory() as scratch:
        generate(source, BOOT.name, Path(scratch))
        if read(Path(scratch, "types")) != read(released()):
            sys.exit(f"os.types is not what {TYPES} v{LIBRARY} holds. Release it with the new types and raise LIBRARY.")
        for folder in Path(scratch).iterdir():
            if folder.name != "types":
                shutil.copytree(folder, bindings / ("provide" if folder.name in provided else "call") / folder.name)
    (bindings / "go.mod").write_text(GO_MOD)
