import os
import tomllib
from pathlib import Path
from tempfile import TemporaryDirectory

from output import transpile

TYPES = Path("os/share/interfaces/types")


def generated(folder):
    with TemporaryDirectory() as temp:
        transpile("types", str(folder / "build/package.wasm"), env={**os.environ, "OUTPUT": temp})
        return {TYPES / folder.name / path.relative_to(temp): path.read_text() for path in Path(temp).rglob("*.d.ts")}


def contracts():
    members = [Path(member) for member in tomllib.loads(Path("Cargo.toml").read_text())["workspace"]["members"]]
    types = {}
    for folder in members:
        if folder.parent == Path("packages"):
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
