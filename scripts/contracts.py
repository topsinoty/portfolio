"""Generate everything built from the contracts. Each contract is a Smithy file beside the module that owns it."""

import hashlib
import json
import subprocess
import sys
from pathlib import Path

import bindings
import pins
import wit

OUT = Path("os/share/contracts")


def model():
    sources = sorted(str(path) for folder in ("modules", "os/boot") for path in Path(folder).rglob("*.smithy"))
    for command in ("validate", "ast"):
        done = subprocess.run(["smithy", command, *sources], capture_output=True, text=True, check=False)
        if done.returncode:
            sys.exit(f"smithy {command} failed:\n{done.stdout}{done.stderr}")
    return json.loads(done.stdout)["shapes"]


def edges(shape):
    for member in [*shape.get("members", {}).values(), shape.get("member")]:
        if member:
            yield member["target"]
    for key in ("input", "output"):
        if key in shape:
            yield shape[key]["target"]
    for key in ("operations", "errors"):
        yield from (item["target"] for item in shape.get(key, []))


def closure(shapes, root):
    seen, pending = {}, [root]
    while pending:
        key = pending.pop()
        if key in seen or key not in shapes:
            continue
        seen[key] = shapes[key]
        pending += list(edges(shapes[key]))
    return dict(sorted(seen.items()))


def canonical(value):
    return (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False) + "\n").encode()


def generate():
    shapes = model()
    files, catalog = {"model.json": canonical(shapes)}, []
    types = closure(shapes, "os.types#Plan") | {key: shape for key, shape in shapes.items() if wit.namespace(key) == "os.types"}
    files["wit/deps/types.wit"] = wit.package("os.types", "types", wit.TYPES, types).encode()
    for key, shape in sorted(shapes.items()):
        if shape["type"] != "service":
            continue
        name, version = wit.kebab(wit.local(key)), shape["version"]
        closed = closure(shapes, key)
        bundle = canonical({"service": key, "version": version, "shapes": closed})
        pin = "sha256:" + hashlib.sha256(bundle).hexdigest()
        files[f"bundles/{name}@{version}.json"] = bundle
        files[f"wit/deps/{name}.wit"] = wit.package(wit.namespace(key), name, version, closed).encode()
        catalog.append({"service": key, "version": version, "pin": pin, "interface": f"os:{name}/{name}@{version}"})
    imports = "".join(f"    import os:{wit.kebab(wit.local(item['service']))}/{wit.kebab(wit.local(item['service']))}@{item['version']};\n" for item in catalog)
    files["wit/contracts.wit"] = f"package os:contracts;\n\nworld contracts {{\n{imports}}}\n".encode()
    deps = {path.removeprefix("wit/"): data for path, data in files.items() if path.startswith("wit/deps/")}
    files |= bindings.generate(deps, [item["interface"] for item in catalog])
    files["catalog.json"] = json.dumps(catalog, indent=2).encode() + b"\n"
    files["names.json"] = canonical(names(shapes))
    return files


def names(shapes):
    operations = {key: wit.script(wit.local(key)) for key, shape in shapes.items() if shape["type"] == "operation"}
    cases = {key: {name: wit.kebab(name).lstrip("%") for name in shape["members"]} for key, shape in shapes.items() if shape["type"] == "enum"}
    fields = {key: {name: wit.script(name) for name in shape["members"]} for key, shape in shapes.items() if shape["type"] == "structure"}
    return {"operations": operations, "members": cases | fields}


def main():
    files = generate()
    pins.keep(json.loads(files["catalog.json"]))
    present = {str(path.relative_to(OUT)) for path in OUT.rglob("*") if path.is_file()} if OUT.exists() else set()
    stale = sorted({path for path, data in files.items() if not (OUT / path).exists() or (OUT / path).read_bytes() != data} | (present - files.keys()))
    if "--check" in sys.argv:
        if stale:
            sys.exit("os/share/contracts does not match the contracts, run scripts/contracts.py: " + ", ".join(stale))
        return
    for path in present - files.keys():
        (OUT / path).unlink()
    for path, data in files.items():
        (OUT / path).parent.mkdir(parents=True, exist_ok=True)
        (OUT / path).write_bytes(data)


if __name__ == "__main__":
    main()
