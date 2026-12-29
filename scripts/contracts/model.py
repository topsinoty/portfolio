"""Read the contracts of this repository and of each fetched module, and refuse two that say something else about one shape."""

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from topsi.contracts import shapes as read


def held(folder):
    return read("--no-config", str(folder))


def sources():
    """One file of each contract: the owner's here, or the first module that holds it."""
    found = {}
    for folder in (Path("modules/boot"), Path("os/boot"), *sorted(Path("build/modules").glob("*/contracts"))):
        for path in sorted(folder.rglob("*.smithy")):
            found.setdefault(path.name, path)
    return found.values()


def agreed():
    shapes, folders = read(), sorted(Path("build/modules").glob("*/contracts"))
    with ThreadPoolExecutor() as pool:
        for folder, copied in zip(folders, pool.map(held, folders), strict=True):
            other = [key for key, shape in copied.items() if shapes.setdefault(key, shape) != shape]
            if other:
                sys.exit(f"{folder} says something else about {', '.join(other)}")
    return dict(sorted(shapes.items()))
