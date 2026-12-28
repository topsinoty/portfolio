"""Give each module what it binds against inside its own build folder, so no module names a path outside itself.

Every module gets build/wit: the contract packages under deps, and its world. The world is a module's own world.wit,
or else is written from its manifest.toml, or world.toml for the image the loader never admits. Each example under
docs/examples/<kind>/<language> with a manifest.toml gets the same, its world named after its kind. Boot also gets the
deployment's trusted inputs under build/config, and Catalog the bundles it serves under build/contracts.
"""

import json
import shutil
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACTS = ROOT / "os/share/contracts"
WIT = CONTRACTS / "wit"
TRUSTED = [ROOT / "os/etc/profile.toml", ROOT / "os/etc/policy.toml", CONTRACTS / "catalog.json"]


def interfaces():
    catalog = json.loads((CONTRACTS / "catalog.json").read_text())
    return {f"{entry['service']}@{entry['version']}": entry["interface"] for entry in catalog}


def world(name, declared, names):
    imports = declared.get("imports", []) + declared.get("optional", [])
    lines = [f"    import {names[reference]};" for reference in imports]
    lines += [f"    export {names[reference]};" for reference in declared.get("exports", [])]
    body = "\n".join(lines)
    return f"package module:{name};\n\nworld {name} {{\n{body}\n}}\n"


def replace(folder):
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    return folder


def bind(module, name, names):
    wit = replace(module / "build/wit")
    shutil.copytree(WIT / "deps", wit / "deps")
    if (module / "world.wit").exists():
        shutil.copy(module / "world.wit", wit / "world.wit")
        return
    declaration = next((module / name for name in ("manifest.toml", "world.toml") if (module / name).exists()), None)
    if declaration is None:
        shutil.copy(WIT / "contracts.wit", wit / "contracts.wit")
        return
    declared = tomllib.loads(declaration.read_text())
    (wit / "world.wit").write_text(world(name, declared, names))


def main():
    names = interfaces()
    declared = [*ROOT.glob("modules/*/Cargo.toml"), *ROOT.glob("modules/*/go.mod")]
    for module in sorted({path.parent for path in declared}):
        bind(module, module.name, names)
    for example in sorted(ROOT.glob("docs/examples/*/*/manifest.toml")):
        bind(example.parent, example.parent.parent.name, names)
    config = replace(ROOT / "modules/boot/build/config")
    for source in TRUSTED:
        shutil.copy(source, config / source.name)
    served = replace(ROOT / "modules/catalog/build/contracts")
    shutil.copy(CONTRACTS / "catalog.json", served / "catalog.json")
    shutil.copytree(CONTRACTS / "bundles", served / "bundles")


if __name__ == "__main__":
    main()
