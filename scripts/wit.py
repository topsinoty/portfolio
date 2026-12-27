import re

KEYWORDS = {"list", "type", "result", "option", "string", "stream", "future", "own", "borrow", "resource", "func", "use", "with",
            "include", "record", "enum", "flags", "variant", "interface", "world", "package", "export", "import", "static",
            "constructor", "bool", "char", "tuple", "as", "from", "async"}
SCALARS = {"smithy.api#Blob": "list<u8>", "smithy.api#Boolean": "bool", "smithy.api#Integer": "s32", "smithy.api#String": "string"}
TYPES = "0.4.0"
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
    text = shape.get("traits", {}).get("smithy.api#documentation")
    constraints = [f"{key.removeprefix('smithy.api#')} " + ", ".join(f"{bound} {limit}" for bound, limit in value.items()) for key, value in shape.get("traits", {}).items() if key in ("smithy.api#range", "smithy.api#length")]
    lines = ([text] if text else []) + [f"Constraint: {item}." for item in constraints]
    return [f"{indent}/// {line}" for line in lines]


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
    if kind == "list":
        return head + [f"    type {kebab(name)} = list<{reference(shape['member']['target'])}>;"]
    return head + [f"    type {kebab(name)} = {PRIMITIVE[kind]};"]


def uses(shapes, space):
    used = {local(member["target"]) for shape in shapes.values() for member in [*shape.get("members", {}).values(), shape.get("member", {})] if member and namespace(member["target"]) == "os.types"}
    used |= {local(shape[edge]["target"]) for shape in shapes.values() if shape["type"] == "operation" for edge in ("input", "output") if namespace(shape[edge]["target"]) == "os.types"}
    return [] if space == "os.types" else [f"    use os:types/types@{TYPES}.{{{', '.join(sorted(kebab(name) for name in used | {'Error'}))}}};"]


def function(name, operation, shapes):
    inputs = shapes.get(operation["input"]["target"], {"members": {}})["members"]
    outputs = shapes.get(operation["output"]["target"], {"members": {}})["members"]
    parameters = ", ".join(f"{kebab(key)}: {member_type(value)}" for key, value in sorted(inputs.items()))
    if not outputs:
        result = "_"
    elif len(outputs) == 1:
        result = member_type(next(iter(outputs.values())))
    else:
        result = f"{kebab(name)}-output"
    lines = []
    if len(outputs) > 1:
        lines = definition(f"{name}Output", {"type": "structure", "members": outputs})
    return lines + docs(operation, "    ") + [f"    {kebab(name)}: func({parameters}) -> result<{result}, error>;"]


def package(space, interface, version, shapes):
    owned = {key: shape for key, shape in shapes.items() if namespace(key) == space}
    lines = [f"package os:{interface}@{version};", "", f"interface {interface} {{", *uses(owned, space)]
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
