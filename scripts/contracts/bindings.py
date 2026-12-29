"""Write one WIT world for the bootloader, each fetched module and each example, and Go bindings of a world."""

import shutil
import subprocess
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

import wit

BOOT = Path("modules/boot")
MODULE = "topsinoty.com/os/share/contracts"
TYPES = "github.com/topsinoty/topsi-lib/go"
SHARED = f"os:types/types@{wit.TYPES}"
GO_MOD = f"module {MODULE}\n\ngo 1.27.5\n\nrequire (\n\t{TYPES} v0.1.0\n\tgo.bytecodealliance.org/cm v0.3.0\n)\n"


def world(name, described, catalog):
    known = {f"{entry['service']}@{entry['version']}": entry["interface"] for entry in catalog}
    imports = [*described.get("imports", []), *described.get("libraries", [])]
    lines = [*(f"    import {known[one]};" for one in imports), *(f"    export {known[one]};" for one in described["exports"])]
    return "\n".join([f"world {name} {{", *lines, "}", ""])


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


def write(source, bindings):
    provided = {reference.split("#")[0].split(".")[1] for reference in tomllib.loads((BOOT / "world.toml").read_text())["exports"]}
    with TemporaryDirectory() as scratch:
        generate(source, BOOT.name, Path(scratch))
        for folder in Path(scratch).iterdir():
            if folder.name != "types":
                shutil.copytree(folder, bindings / ("provide" if folder.name in provided else "call") / folder.name)
    (bindings / "go.mod").write_text(GO_MOD)
