"""Generate the Go bindings of every contract: one package to call it, one to provide it, and the types both share."""

import os
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

MODULE = "topsinoty.com/os/share/contracts"
SIDES = {"call": "import", "provide": "export"}
GO_MOD = f"module {MODULE}\n\ngo 1.27.5\n\nrequire go.bytecodealliance.org/cm v0.3.0\n"
EMBED = """package contracts

import "embed"

//go:embed catalog.json
var Catalog []byte

//go:embed bundles
var Bundles embed.FS
"""


def worlds(interfaces):
    for side, direction in SIDES.items():
        body = "".join(f"    {direction} {name};\n" for name in interfaces)
        yield f"world {side} {{\n{body}}}\n"


def package(folder, target):
    shared = re.compile(r'"[^"]+/os/types/types"')
    for source in sorted(folder.iterdir()):
        yield f"{target}/{source.name}", shared.sub(f'"{MODULE}/types"', source.read_text()).encode()


def generate(wit, interfaces):
    files = {"go.mod": GO_MOD.encode(), "contracts.go": EMBED.encode()}
    with TemporaryDirectory() as scratch:
        source = Path(scratch, "wit")
        for path, data in wit.items():
            target = source / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        (source / "world.wit").write_text("package module:contracts;\n\n" + "\n".join(worlds(interfaces)))
        for side in SIDES:
            out = Path(scratch, side)
            command = ["go", "tool", "wit-bindgen-go", "generate", "--world", f"module:contracts/{side}", "--out", str(out), "--package-root", side, str(source)]
            subprocess.run(command, cwd="modules/contracts", env={**os.environ, "GOWORK": "off"}, check=True, capture_output=True)
            for folder in sorted((out / "os").iterdir()):
                if folder.name == "types":
                    files |= package(folder / "types", "types")
                else:
                    files |= package(folder / folder.name, f"{side}/{folder.name}")
    return files
