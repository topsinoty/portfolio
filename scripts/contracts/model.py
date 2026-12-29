"""Read the contracts of this repository and of each fetched module, and refuse two that say something else about one shape."""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


def read(*options):
    done = subprocess.run(["smithy", "ast", *options], capture_output=True, text=True, check=False)
    if done.returncode:
        sys.exit(f"smithy ast failed:\n{done.stdout}{done.stderr}")
    return json.loads(done.stdout)["shapes"]


def held(folder):
    return read("--no-config", str(folder))


def agreed():
    shapes, folders = read(), sorted(Path("build/modules").glob("*/contracts"))
    with ThreadPoolExecutor() as pool:
        for folder, copied in zip(folders, pool.map(held, folders), strict=True):
            other = [key for key, shape in copied.items() if shapes.setdefault(key, shape) != shape]
            if other:
                sys.exit(f"{folder} says something else about {', '.join(other)}")
    return dict(sorted(shapes.items()))
