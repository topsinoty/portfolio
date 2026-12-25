import os
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from output import transpile

INTERFACES = Path("os/share/interfaces")
TYPES = INTERFACES / "types"
SCHEMA = Path("os/share/schemas/release.schema.json")


def generated(source):
    with TemporaryDirectory() as temp:
        transpile("types", str(source), env={**os.environ, "OUTPUT": temp})
        return {TYPES / source.stem / path.relative_to(temp): path.read_text() for path in Path(temp).rglob("*.d.ts")}


def contracts():
    types = {}
    for source in sorted(INTERFACES.glob("*.wit")):
        if "\nworld " in source.read_text():
            types.update(generated(source))
    schema = subprocess.run(["cargo", "run", "--quiet", "--locked", "-p", "topsi-pkgm", "--example", "release-schema", "--features", "schema"], check=True, capture_output=True, text=True)
    types[SCHEMA] = schema.stdout
    return types


def write():
    types = contracts()
    shutil.rmtree(TYPES, ignore_errors=True)
    for path, text in types.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)


def verify():
    types = contracts()
    extra = {path for path in TYPES.rglob("*.d.ts") if path not in types}
    stale = sorted(str(path) for path, text in types.items() if not path.exists() or path.read_text() != text)
    stale += sorted(str(path) for path in extra)
    if stale:
        raise ValueError("Generated contracts differ from their source, run pnpm contracts: " + ", ".join(stale))
