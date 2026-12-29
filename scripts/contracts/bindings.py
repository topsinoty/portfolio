"""Write one WIT world for the bootloader and each example, and the Go bindings of the bootloader's."""

import shutil
import subprocess
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

BOOT = Path("modules/boot")
MODULE = "topsinoty.com/os/share/contracts"
TYPES = "github.com/topsinoty/topsi-lib/go"
GO_MOD = f"module {MODULE}\n\ngo 1.27.5\n\nrequire (\n\t{TYPES} v0.1.0\n\tgo.bytecodealliance.org/cm v0.3.0\n)\n"


def world(name, imports, exports):
    lines = [*(f"    import {one};" for one in imports), *(f"    export {one};" for one in exports)]
    return "\n".join([f"world {name} {{", *lines, "}", ""])


def declared():
    yield BOOT.name, tomllib.loads((BOOT / "world.toml").read_text())
    for path in sorted(Path("docs/examples").glob("*/*/manifest.toml")):
        yield f"{path.parent.parent.name}-{path.parent.name}", tomllib.loads(path.read_text())


def worlds(catalog):
    known = {f"{entry['service']}@{entry['version']}": entry["interface"] for entry in catalog}
    found = []
    for name, described in declared():
        imports = [*described.get("imports", []), *described.get("libraries", [])]
        found.append(world(name, map(known.get, imports), map(known.get, described["exports"])))
    return "\n".join(["package module:worlds;", "", *found])


def write(wit, bindings):
    bindings.mkdir()
    (bindings / "go.mod").write_text(GO_MOD)
    provided = {reference.split("#")[0].split(".")[1] for reference in tomllib.loads((BOOT / "world.toml").read_text())["exports"]}
    with TemporaryDirectory() as scratch:
        command = ["wit-bindgen-go", "generate", "--out", scratch, "--package-root", "generated", "--world", f"module:worlds/{BOOT.name}"]
        subprocess.run([*command, str(wit)], check=True, capture_output=True)
        for folder in Path(scratch, "os").iterdir():
            if folder.name != "types":
                side = "provide" if folder.name in provided else "call"
                shutil.copytree(folder / folder.name, bindings / side / folder.name)
    for source in bindings.rglob("*.go"):
        source.write_text(source.read_text().replace('"generated/os/types/types"', f'"{TYPES}/types"'))
