"""Make, check and pack an app for a topsi OS, in any language."""

import argparse
import os
import sys
from pathlib import Path

import tomlkit

from topsi import app, manifest
from topsi.system import DEFAULT, Refused, System

HERE = Path()
IGNORED = "wit/\nartifact.wasm\nartifact.id\n"


def new(system, name, kind):
    folder = HERE / name
    exported, imported = app.KINDS[kind]
    folder.mkdir()
    described = {"name": name, "version": "0.1.0", "imports": [], "exports": []}
    (folder / app.MANIFEST).write_text(tomlkit.dumps(described | {"needs": [], "limits": app.LIMITS}))
    (folder / ".gitignore").write_text(IGNORED)
    made = app.App(folder, system)
    made.sync()
    if exported:
        made.add(exported, [], "exports")
    for service, actions in imported.items():
        made.add(service, actions)
    return f"Made {folder}. Build a module for the world in {name}/wit with your language's tools, then run topsi pack <module> there."


def add(system, contract, actions, serve):
    app.App(HERE, system).add(contract, actions, "exports" if serve else "imports")
    return "Wrote contracts/, wit/ and manifest.toml"


def sync(system):
    app.App(HERE, system).sync()
    return f"contracts/ and wit/ are what {system.address} has"


def check(system):
    problems = list(app.App(HERE, system).problems())
    if problems:
        raise Refused("\n".join(problems))
    return "Nothing is wrong"


def pack(system, module, folder, out):
    artifact, identity = app.App(folder, system).pack(module)
    out.write_bytes(artifact)
    out.with_suffix(".id").write_text(identity)
    return f"Wrote {out}, {len(artifact) // 1024} KiB"


def parsed():
    parser = argparse.ArgumentParser(prog="topsi", description=__doc__)
    parser.add_argument("--system", default=os.environ.get("TOPSI_SYSTEM", DEFAULT), help="where the OS serves its system files, or their folder")
    commands = parser.add_subparsers(dest="chosen", required=True)
    described = commands.add_parser("new", help="make a folder for an app")
    described.add_argument("name")
    described.add_argument("--kind", choices=app.KINDS, default="window", help="a window, a command for the terminal, or a service for other apps")
    described.set_defaults(act=lambda system, given: new(system, given.name, given.kind))
    described = commands.add_parser("add", help="use a contract, and ask for the right to call these operations")
    described.add_argument("contract", help="its name, or the path or link of a .smithy file")
    described.add_argument("actions", nargs="*")
    described.add_argument("--serve", action="store_true", help="this app implements the contract")
    described.set_defaults(act=lambda system, given: add(system, given.contract, given.actions, given.serve))
    described = commands.add_parser("sync", help="move to the contracts the OS has now")
    described.set_defaults(act=lambda system, given: sync(system))
    described = commands.add_parser("check", help="say what the OS would refuse")
    described.set_defaults(act=lambda system, given: check(system))
    described = commands.add_parser("pack", help="make the artifact that is installed")
    described.add_argument("module", type=Path)
    described.add_argument("--folder", type=Path, default=HERE)
    described.add_argument("--out", type=Path, default=HERE / "artifact.wasm")
    described.set_defaults(act=lambda system, given: pack(system, given.module, given.folder, given.out))
    return parser.parse_args()


def main():
    given = parsed()
    try:
        print(given.act(System(given.system), given))
    except (Refused, FileExistsError) as refused:
        sys.exit(str(refused))


if __name__ == "__main__":
    main()
