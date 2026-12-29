"""Assemble build/topsi, the repository people install topsi from: the tool, the contracts it knows and the example apps."""

import sys
from pathlib import Path

sys.path.insert(0, "tools/topsi")

from topsi.folder import match, read

TOOL = Path("tools/topsi")
SHARE = Path("os/share")
EXAMPLES = Path("docs/examples")
OUT = Path("build/topsi")
SYSTEM = ("profile.toml", "contracts/catalog.json", "contracts/bundles/*", "contracts/smithy/*", "contracts/wit/deps/*")


def tool():
    files = {path.name: path.read_bytes() for path in (TOOL / "topsi").glob("*.py")}
    system = {f"system/{path.relative_to(SHARE)}": path.read_bytes() for wanted in SYSTEM for path in SHARE.glob(wanted)}
    return files | system


def examples():
    return {f"{app}/{path}": data for app in ("notes", "tally") for path, data in read(EXAMPLES / app).items()}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name in ("README.md", "pyproject.toml", "uv.lock"):
        (OUT / name).write_bytes((TOOL / name).read_bytes())
    (OUT / ".gitignore").write_text(".venv/\n__pycache__/\n")
    match(OUT / "topsi", tool())
    match(OUT / "examples", examples())
    print(f"Wrote {OUT}")


main()
