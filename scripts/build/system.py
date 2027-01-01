"""Fetch the release of the system os/etc/system.toml pins into build/system, and refuse one that is not what was pinned."""

import hashlib
import shutil
import sys
import tarfile
import tomllib
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

PIN = Path("os/etc/system.toml")
CACHE = Path("node_modules/.cache/system")
OUT = Path("build/system")


def release(url, sha256):
    kept = CACHE / f"{sha256}.tar.gz"
    if kept.exists():
        return kept.read_bytes()
    with urlopen(url) as answer:
        found = answer.read()
    if hashlib.sha256(found).hexdigest() != sha256:
        sys.exit(f"{url} is not what {PIN} pins")
    CACHE.mkdir(parents=True, exist_ok=True)
    kept.write_bytes(found)
    return found


def main():
    pin = tomllib.loads(PIN.read_text())
    mark = OUT.with_suffix(".sha256")
    if mark.exists() and mark.read_text() == pin["sha256"]:
        return
    found = release(**pin)
    shutil.rmtree(OUT, ignore_errors=True)
    with tarfile.open(fileobj=BytesIO(found)) as archive:
        archive.extractall(OUT, filter="data")
    mark.write_text(pin["sha256"])


if __name__ == "__main__":
    main()
