import json
from pathlib import Path

MODEL = Path(__file__).resolve().parent.parent / "os/share/contracts/model.json"
DOCUMENTATION = "smithy.api#documentation"


def name(member):
    return member["target"].split("#")[1]


def fields(shape):
    members = shape.get("members", {}).items()
    return ", ".join(f"{key}{'' if 'smithy.api#required' in member.get('traits', {}) else '?'} {name(member)}" for key, member in members) or "none"


def limits(shape):
    return " ".join(f"{bound} {limit}" for value in shape.get("traits", {}).values() if isinstance(value, dict) for bound, limit in value.items())


def definition(shape):
    kind = shape["type"]
    if kind == "structure":
        return fields(shape)
    if kind == "enum":
        return ", ".join(shape["members"])
    return f"list of {name(shape['member'])}" if kind == "list" else f"{kind} {limits(shape)}".strip()


def contract(shapes, key):
    service = shapes[key]
    lines = [f"## {key.split('#')[1]}", "", f"`{key}@{service['version']}`", "", service["traits"][DOCUMENTATION], ""]
    lines += ["| Operation | Input | Output | Guarantee |", "| --- | --- | --- | --- |"]
    for item in service["operations"]:
        operation = shapes[item["target"]]
        ends = [fields(shapes.get(operation[end]["target"], {})) for end in ("input", "output")]
        lines.append(f"| {' | '.join([name(item), *ends, operation['traits'][DOCUMENTATION]])} |")
    return [*lines, ""]


def reference():
    shapes = json.loads(MODEL.read_text())
    lines = ["---", "type: reference", "---", "", "# Contracts", "", "Drawn from the Smithy files. A question mark marks an optional member.", ""]
    for key in sorted(key for key, shape in shapes.items() if shape["type"] == "service"):
        lines += contract(shapes, key)
    lines += ["## Shared types", "", "| Name | Definition |", "| --- | --- |"]
    lines += [f"| {key.split('#')[1]} | {definition(shape)} |" for key, shape in sorted(shapes.items()) if key.startswith("os.types#")]
    return "\n".join(lines) + "\n"
