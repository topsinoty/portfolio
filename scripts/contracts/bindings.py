"""Write one WIT world for each module and example, and the Go bindings: one package to call a contract, one to provide it."""

import os
import shutil
import subprocess
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

MODULE = "topsinoty.com/os/share/contracts"
GO_MOD = f"module {MODULE}\n\ngo 1.27.5\n\nrequire go.bytecodealliance.org/cm v0.3.0\n"


def world(name, imports, exports):
    lines = [*(f"    import {one};" for one in imports), *(f"    export {one};" for one in exports)]
    return "\n".join([f"world {name} {{", *lines, "}", ""])


def declared():
    for path in sorted([*Path("modules").glob("*/manifest.toml"), *Path("modules").glob("*/world.toml")]):
        yield path.parent.name, tomllib.loads(path.read_text())
    for path in sorted(Path("docs/examples").glob("*/*/manifest.toml")):
        yield f"{path.parent.parent.name}-{path.parent.name}", tomllib.loads(path.read_text())


def worlds(catalog):
    known = {f"{entry['service']}@{entry['version']}": entry["interface"] for entry in catalog}
    found = [world("call", known.values(), []), world("provide", [], known.values())]
    for name, described in declared():
        sides = [[known[reference] for reference in described.get(side, [])] for side in ("imports", "exports")]
        found.append(world(name, *sides))
    return "\n".join(["package module:worlds;", "", *found])


def write(contracts):
    (contracts / "go.mod").write_text(GO_MOD)
    wit = str((contracts / "wit").resolve())
    for side in ("call", "provide"):
        with TemporaryDirectory() as scratch:
            command = ["go", "tool", "wit-bindgen-go", "generate", "--out", scratch, "--package-root", side]
            command += ["--world", f"module:worlds/{side}", wit]
            subprocess.run(command, cwd="modules/contracts", env={**os.environ, "GOWORK": "off"}, check=True, capture_output=True)
            for folder in Path(scratch, "os").iterdir():
                target = contracts / ("types" if folder.name == "types" else f"{side}/{folder.name}")
                shutil.copytree(folder / folder.name, target, dirs_exist_ok=True)
        for source in [*contracts.glob(f"{side}/*/*.go"), *contracts.glob("types/*.go")]:
            source.write_text(source.read_text().replace(f'"{side}/os/types/types"', f'"{MODULE}/types"'))
