"""Generate everything built from the contracts into os/share, and refuse a contract changed under a pinned version."""

import hashlib
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bindings
import folder
import schemas
import wit

OUT = Path("os/share")
SCHEMAS = Path("build/contracts")
PINS = Path("scripts/contracts/pins.json")


def model():
    done = subprocess.run(["smithy", "ast"], capture_output=True, text=True, check=False)
    if done.returncode:
        sys.exit(f"smithy ast failed:\n{done.stdout}{done.stderr}")
    return json.loads(done.stdout)["shapes"]


def targets(shape):
    members = [*shape.get("members", {}).values(), shape.get("member"), shape.get("input"), shape.get("output")]
    listed = [*members, *shape.get("operations", []), *shape.get("errors", [])]
    return [item["target"] for item in listed if item]


def closure(shapes, root):
    seen, pending = {}, [root]
    while pending:
        key = pending.pop()
        if key in shapes and key not in seen:
            seen[key] = shapes[key]
            pending += targets(shapes[key])
    return dict(sorted(seen.items()))


def canonical(value):
    return (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False) + "\n").encode()


def names(shapes):
    found = {"structure": {}, "enum": {}, "operation": {}}
    for key, shape in shapes.items():
        if shape["type"] == "structure":
            found["structure"][key] = {name: wit.script(name) for name in shape["members"]}
        elif shape["type"] == "enum":
            found["enum"][key] = {name: wit.kebab(name).lstrip("%") for name in shape["members"]}
        elif shape["type"] == "operation":
            found["operation"][key] = wit.script(wit.local(key))
    return {"operations": found["operation"], "members": found["enum"] | found["structure"]}


def pin(catalog):
    known = json.loads(PINS.read_text())
    found = {f"{entry['service']}@{entry['version']}": entry["pin"] for entry in catalog}
    changed = [name for name in found if known.get(name, found[name]) != found[name]]
    if changed:
        sys.exit(f"Changed without a new version: {', '.join(changed)}. If it was never released, delete its line in {PINS}.")
    PINS.write_text(json.dumps(known | found, indent=2, sort_keys=True) + "\n")


def generate(shapes):
    shared = {key: shape for key, shape in shapes.items() if wit.namespace(key) == "os.types"}
    types = wit.package("os.types", "types", wit.TYPES, shared)
    files, catalog = {"model.json": canonical(shapes), "wit/deps/types.wit": types.encode()}, []
    for key, shape in sorted(shapes.items()):
        if shape["type"] != "service":
            continue
        name, version, closed = wit.kebab(wit.local(key)), shape["version"], closure(shapes, key)
        bundle = canonical({"service": key, "version": version, "shapes": closed})
        files[f"bundles/{name}@{version}.json"] = bundle
        files[f"wit/deps/{name}.wit"] = wit.package(wit.namespace(key), name, version, closed).encode()
        digest = "sha256:" + hashlib.sha256(bundle).hexdigest()
        catalog.append({"service": key, "version": version, "pin": digest, "interface": f"os:{name}/{name}@{version}"})
    return files | {"names.json": canonical(names(shapes))}, catalog


def main():
    shapes = model()
    files, catalog = generate(shapes)
    pin(catalog)
    files["catalog.json"] = json.dumps(catalog, indent=2).encode() + b"\n"
    files["wit/worlds.wit"] = bindings.worlds(catalog).encode()
    with TemporaryDirectory() as scratch:
        built = Path(scratch)
        folder.match(built / "contracts", files)
        bindings.write(built / "contracts/wit", built / "go")
        folder.match(OUT, folder.read(built))
    folder.match(SCHEMAS, dict(schemas.files(shapes)))


if __name__ == "__main__":
    main()
