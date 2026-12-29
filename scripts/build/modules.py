"""Fetch the release of every module os/etc/modules.toml pins into build/modules, and refuse one that is not what was pinned."""

import hashlib
import shutil
import sys
import tarfile
import tomllib
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

PINS = Path("os/etc/modules.toml")
CACHE = Path("node_modules/.cache/modules")
OUT = Path("build/modules")


def release(url, sha256):
    kept = CACHE / f"{sha256}.tar.gz"
    if kept.exists():
        return kept.read_bytes()
    with urlopen(url) as answer:
        found = answer.read()
    if hashlib.sha256(found).hexdigest() != sha256:
        sys.exit(f"{url} is not what {PINS} pins")
    CACHE.mkdir(parents=True, exist_ok=True)
    kept.write_bytes(found)
    return found


def main():
    pins = tomllib.loads(PINS.read_text())
    for folder in OUT.glob("*/"):
        if folder.name not in pins:
            shutil.rmtree(folder)
    for name, pin in pins.items():
        folder, mark = OUT / name, OUT / name / "sha256"
        if mark.exists() and mark.read_text() == pin["sha256"]:
            continue
        found = release(**pin)
        shutil.rmtree(folder, ignore_errors=True)
        with tarfile.open(fileobj=BytesIO(found)) as archive:
            archive.extractall(folder, filter="data")
        mark.write_text(pin["sha256"])


if __name__ == "__main__":
    main()
