"""Write one WIT world for the bootloader and each example, and the Go bindings of the bootloader's."""

import shutil
import subprocess
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

import wit

BOOT = Path("modules/boot")
MODULE = "topsinoty.com/os/share/contracts"
TYPES = "github.com/topsinoty/topsi-lib/go"
GO_MOD = f"module {MODULE}\n\ngo 1.27.5\n\nrequire (\n\t{TYPES} v0.1.0\n\tgo.bytecodealliance.org/cm v0.3.0\n)\n"


def interfaces(catalog):
    return {"os.types": f"os:types/types@{wit.TYPES}"} | {f"{entry['service']}@{entry['version']}": entry["interface"] for entry in catalog}


def world(name, described, known):
    imports = [*described.get("imports", []), *described.get("libraries", [])]
    lines = [*(f"    import {known[one]};" for one in imports), *(f"    export {known[one]};" for one in described["exports"])]
    return "\n".join([f"world {name} {{", *lines, "}", ""])


def declared():
    yield BOOT.name, tomllib.loads((BOOT / "world.toml").read_text())
    for path in sorted(Path("docs/examples").glob("*/*/manifest.toml")):
        yield f"{path.parent.parent.name}-{path.parent.name}", tomllib.loads(path.read_text())


def worlds(catalog):
    known = interfaces(catalog)
    return "\n".join(["package module:worlds;", "", *(world(name, described, known) for name, described in declared())])


def write(source, bindings):
    bindings.mkdir()
    (bindings / "go.mod").write_text(GO_MOD)
    provided = {reference.split("#")[0].split(".")[1] for reference in tomllib.loads((BOOT / "world.toml").read_text())["exports"]}
    with TemporaryDirectory() as scratch:
        command = ["wit-bindgen-go", "generate", "--out", scratch, "--package-root", "generated", "--world", f"module:worlds/{BOOT.name}"]
        subprocess.run([*command, str(source)], check=True, capture_output=True)
        for folder in Path(scratch, "os").iterdir():
            if folder.name != "types":
                side = "provide" if folder.name in provided else "call"
                shutil.copytree(folder / folder.name, bindings / side / folder.name)
    for path in bindings.rglob("*.go"):
        path.write_text(path.read_text().replace('"generated/os/types/types"', f'"{TYPES}/types"'))
