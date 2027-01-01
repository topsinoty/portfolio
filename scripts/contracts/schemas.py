"""Write the encoded form of every contract type as a zod schema, one file for each namespace."""

SCALARS = {"Blob": "z.string()", "Boolean": "z.boolean()", "Integer": "z.int()", "String": "z.string()", "Unit": "z.strictObject({})"}
SIMPLE = {"string": "z.string()", "long": "z.int()"}
BOUNDS = {("range", "min"): "z.minimum", ("range", "max"): "z.maximum", ("length", "min"): "z.minLength", ("length", "max"): "z.maxLength"}


def local(target):
    return target.split("#")[1]


def namespace(target):
    return target.split("#")[0]


def targets(shape):
    return [member["target"] for member in [*shape.get("members", {}).values(), *([shape["member"]] if "member" in shape else [])]]


def in_order(shapes):
    placed = {}

    def place(key):
        if key in shapes and key not in placed:
            for target in targets(shapes[key]):
                place(target)
            placed[key] = shapes[key]

    for key in sorted(shapes):
        place(key)
    return placed


def reference(target):
    return SCALARS.get(local(target)) if target.startswith("smithy.api#") else local(target)


def member(found):
    kind = reference(found["target"])
    return kind if "smithy.api#required" in found.get("traits", {}) else f"z.optional({kind})"


def schema(shape):
    kind = shape["type"]
    if kind == "structure":
        return f"z.strictObject({{ {', '.join(f'{key}: {member(value)}' for key, value in shape['members'].items())} }})"
    if kind == "union":
        return f"z.union([{', '.join(f'z.strictObject({{ {key}: {reference(value["target"])} }})' for key, value in shape['members'].items())}])"
    if kind == "enum":
        return f"z.enum([{', '.join(repr(name) for name in shape['members'])}])"
    if kind == "list":
        return f"z.array({reference(shape['member']['target'])})"
    traits = shape.get("traits", {}).items()
    checks = [f"{BOUNDS[name[11:], bound]}({limit})" for name, limits in traits if isinstance(limits, dict) for bound, limit in limits.items()]
    return f"{SIMPLE[kind]}.check({', '.join(checks)})" if checks else SIMPLE[kind]


def files(shapes):
    kinds = {"structure", "union", "enum", "list", *SIMPLE}
    kept = {key: shape for key, shape in shapes.items() if shape["type"] in kinds and not key.startswith("smithy.api#")}
    for space in sorted({namespace(key) for key in kept}):
        owned = in_order({key: shape for key, shape in kept.items() if namespace(key) == space})
        shared = sorted({local(target) for shape in owned.values() for target in targets(shape) if space != "os.types" and target.startswith("os.types#")})
        lines = ['import * as z from "zod/mini";', *([f'import {{ {", ".join(shared)} }} from "@contracts/types";'] if shared else []), ""]
        lines += [f"export const {local(key)} = {schema(shape)};" for key, shape in owned.items()]
        yield f"{space.removeprefix('os.')}.ts", ("\n".join(lines) + "\n").encode()
