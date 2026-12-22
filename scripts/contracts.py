import re
import tomllib
from pathlib import Path

TYPES = Path("os/usr/share/interfaces/types")

FACTORIES = """
export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
"""


def declarations(folder):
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
    name = "CoreInstance" if folder.name == "core" else "Instance"
    return f"{head}{body}\n{FACTORIES.replace('Instance', name)}"


def contracts():
    members = tomllib.loads(Path("Cargo.toml").read_text())["workspace"]["members"]
    folders = [Path(member) for member in members if Path(member, "build/native.d.ts").exists()]
    core = declarations(Path("packages/core"))
    return {TYPES / f"{folder.name}.d.ts": contract(folder, core) for folder in folders}


def write():
    TYPES.mkdir(parents=True, exist_ok=True)
    for path, text in contracts().items():
        path.write_text(text)


def verify():
    stale = sorted(str(path) for path, text in contracts().items() if not path.exists() or path.read_text() != text)
    if stale:
        raise ValueError("Package types differ from their contract, run pnpm contracts: " + ", ".join(stale))
