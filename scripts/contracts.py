import os
import re
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

from bindgen import instances
from output import transpile
from wasm import component

TYPES = Path("os/share/interfaces/types")

FACTORIES = """
export declare function createName(config: ConstructorParameters<typeof Class>[0]): Class;
export declare function restoreName(state: Parameters<typeof Class.restore>[0]): Class;
"""


def declarations(folder):
    if not (folder / "build/native.d.ts").exists():
        return {}
    text = (folder / "build/native.d.ts").read_text().split("export type InitInput")[0]
    text = text.replace("/* tslint:disable */\n/* eslint-disable */\n", "")
    blocks = [block.strip() for block in text.split("\n\n")]
    found = (re.match(r"export (?:type|interface|class) (\w+)", block) for block in blocks)
    return {match[1]: block for match, block in zip(found, blocks) if match}


def contract(folder, core):
    own = declarations(folder)
    if folder.name != "core":
        own = {name: block for name, block in own.items() if name not in core}
    body = "\n\n".join(own.values())
    shared = [name for name in core if name not in own and re.search(rf"\b{name}\b", body)]
    head = f'import type {{ {", ".join(shared)} }} from "./core";\nexport type {{ {", ".join(shared)} }};\n\n' if shared else ""
    factories = "".join(FACTORIES.replace("Name", name).replace("Class", cls) for name, cls in instances(folder, body).items())
    return f"{head}{body}\n{factories}"


def generated(folder):
    with TemporaryDirectory() as temp:
        transpile("types", str(folder / "build/package.wasm"), env={**os.environ, "OUTPUT": temp})
        return {TYPES / folder.name / path.relative_to(temp): path.read_text() for path in Path(temp).rglob("*.d.ts")}


def contracts():
    members = [Path(member) for member in tomllib.loads(Path("Cargo.toml").read_text())["workspace"]["members"]]
    folders = [folder for folder in members if Path(folder, "build/native.d.ts").exists()]
    core = declarations(Path("packages/core"))
    types = {TYPES / f"{folder.name}.d.ts": contract(folder, core) for folder in folders}
    for folder in members:
        if folder.parent == Path("packages") and component(folder):
            types.update(generated(folder))
    return types


def write():
    for path, text in contracts().items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)


def verify():
    stale = sorted(str(path) for path, text in contracts().items() if not path.exists() or path.read_text() != text)
    if stale:
        raise ValueError("Package types differ from their contract, run pnpm contracts: " + ", ".join(stale))
