"""Turn Smithy shapes into what a contract is released as: its bundle, its pin and its WIT."""

import hashlib
import json

from topsi import wit

SYSTEM = "os."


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
    """What each operation and member is called in a host's language."""
    operations, members = {}, {}
    for key, shape in shapes.items():
        if shape["type"] == "operation":
            operations[key] = wit.script(wit.local(key))
        elif shape["type"] == "structure":
            members[key] = {name: wit.script(name) for name in shape["members"]}
        elif shape["type"] == "enum":
            members[key] = {name: wit.kebab(name).lstrip("%") for name in shape["members"]}
    return {"operations": operations, "members": members}


def pin(data):
    return "sha256:" + hashlib.sha256(data).hexdigest()


def types(shapes):
    shared = {key: shape for key, shape in shapes.items() if wit.namespace(key) == "os.types"}
    return wit.package("os.types", "types", wit.TYPES, shared).encode()


def contracts(shapes):
    """Each service as its catalog entry, its bundle and its WIT."""
    for key, shape in sorted(shapes.items()):
        if shape["type"] != "service":
            continue
        name, version, closed = wit.kebab(wit.local(key)), shape["version"], closure(shapes, key)
        interface = f"{key.split('.')[0]}:{name}/{name}@{version}"
        described = {"service": key, "version": version, "shapes": closed}
        bundle = canonical(described if key.startswith(SYSTEM) else described | {"interface": interface, "names": names(closed)})
        entry = {"service": key, "version": version, "pin": pin(bundle), "interface": interface}
        yield entry, bundle, wit.package(wit.namespace(key), name, version, closed).encode()


def files(shapes):
    """The folder contracts are read from, without its catalog, and the catalog."""
    found, catalog = {"wit/deps/types.wit": types(shapes)}, []
    for entry, bundle, text in contracts(shapes):
        name = stem(entry)
        found |= {f"bundles/{name}@{entry['version']}.json": bundle, f"wit/deps/{name}.wit": text}
        catalog.append(entry)
    return found, catalog


def stem(entry):
    return entry["interface"].split("/")[1].split("@")[0]
