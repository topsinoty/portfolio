"""Write a Smithy contract as WIT."""

import re

KEYWORDS = {"list", "type", "result", "option", "string", "stream", "future", "own", "borrow", "resource", "func", "use", "with",
            "include", "record", "enum", "flags", "variant", "interface", "world", "package", "export", "import", "static",
            "constructor", "bool", "char", "tuple", "as", "from", "async"}
SCALARS = {"smithy.api#Blob": "list<u8>", "smithy.api#Boolean": "bool", "smithy.api#Integer": "s32", "smithy.api#String": "string", "smithy.api#Unit": "unit"}
TYPES = "0.5.0"
DOCUMENTATION = "smithy.api#documentation"
REPEATABLE = {"smithy.api#readonly": "Read-only.", "smithy.api#idempotent": "Idempotent."}
PRIMITIVE = {"string": "string", "long": "u64", "integer": "s32", "boolean": "bool", "blob": "list<u8>"}


def kebab(name):
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", name).lower().replace("_", "-")
    return f"%{spaced}" if spaced in KEYWORDS else spaced


def script(name):
    first, *rest = kebab(name).lstrip("%").split("-")
    return first + "".join(word.capitalize() for word in rest)


def local(target):
    return target.split("#")[1]


def namespace(target):
    return target.split("#")[0]


def docs(shape, indent):
    traits = shape.get("traits", {})
    lines = [traits.get(DOCUMENTATION), *map(REPEATABLE.get, traits)]
    for name in ("range", "length"):
        limits = ", ".join(f"{bound} {limit}" for bound, limit in traits.get(f"smithy.api#{name}", {}).items())
        lines.append(limits and f"Constraint: {name} {limits}.")
    return [f"{indent}/// {line}" for line in lines if line]


def reference(target):
    return SCALARS.get(target) or kebab(local(target))


def member_type(member):
    kind = reference(member["target"])
    return kind if "smithy.api#required" in member.get("traits", {}) else f"option<{kind}>"


def definition(name, shape):
    kind = shape["type"]
    head = docs(shape, "    ")
    if kind == "structure":
        body = [f"        {kebab(key)}: {member_type(value)}," for key, value in sorted(shape["members"].items())]
        return head + [f"    record {kebab(name)} {{", *body, "    }"]
    if kind == "enum":
        return head + [f"    enum {kebab(name)} {{", *[f"        {kebab(key)}," for key in shape["members"]], "    }"]
    if kind == "union":
        cases = [f"{kebab(key)}({reference(value['target'])})" for key, value in shape["members"].items()]
        return head + [f"    variant {kebab(name)} {{", *[f"        {case.removesuffix('(unit)')}," for case in cases], "    }"]
    alias = f"list<{reference(shape['member']['target'])}>" if kind == "list" else PRIMITIVE[kind]
    return head + [f"    type {kebab(name)} = {alias};"]


def uses(shapes, space):
    if space == "os.types":
        return []
    edges = [edge for shape in shapes.values() for edge in [*shape.get("members", {}).values(), *map(shape.get, ("member", "input", "output"))]]
    used = {"Error"} | {local(edge["target"]) for edge in edges if edge and namespace(edge["target"]) == "os.types"}
    return [f"    use os:types/types@{TYPES}.{{{', '.join(sorted(map(kebab, used)))}}};"]


def function(name, operation, shapes):
    inputs = shapes.get(operation["input"]["target"], {"members": {}})["members"]
    outputs = shapes.get(operation["output"]["target"], {"members": {}})["members"]
    parameters = ", ".join(f"{kebab(key)}: {member_type(value)}" for key, value in sorted(inputs.items()))
    result, lines = "_", []
    if len(outputs) == 1:
        result = member_type(next(iter(outputs.values())))
    elif outputs:
        result = f"{kebab(name)}-output"
        lines = definition(f"{name}Output", {"type": "structure", "members": outputs})
    return lines + docs(operation, "    ") + [f"    {kebab(name)}: func({parameters}) -> result<{result}, error>;"]


def package(space, interface, version, shapes):
    owned = {key: shape for key, shape in shapes.items() if namespace(key) == space}
    lines = [f"package {space.split('.')[0]}:{interface}@{version};", "", f"interface {interface} {{", *uses(owned, space)]
    for key, shape in owned.items():
        if shape["type"] == "service":
            lines[2:2] = docs(shape, "")
        elif shape["type"] == "operation":
            lines += function(local(key), shape, shapes)
        elif shape["type"] != "service" and not {"smithy.api#input", "smithy.api#output"} & shape.get("traits", {}).keys():
            lines += definition(local(key), shape)
    if space == "os.types":
        lines += ["    variant error {", "        rejected(rejected),", "        interrupted(interrupted),", "    }"]
    return "\n".join([*lines, "}", ""])
