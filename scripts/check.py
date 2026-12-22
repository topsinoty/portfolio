import subprocess
import sys
from pathlib import Path

from output import generate, host, node


def check():
    for path in [*Path("scripts").glob("*.py"), *Path("packages").glob("*/src/*.rs")]:
        limit = 100 if path.suffix == ".py" else 300
        if len(path.read_text().splitlines()) > limit:
            raise ValueError(f"{path} exceeds {limit} lines")
    bad = sorted(Path("packages").glob("*/src/*.ts"))
    if bad:
        raise ValueError("package src has ts: " + ", ".join(map(str, bad)))
    subprocess.run(["cargo", "fmt", "--all", "--check"], check=True)
    subprocess.run(["cargo", "clippy", "--workspace", "--all-targets", "--locked", "--", "-D", "warnings"], check=True)
    for command in ["typecheck", "lint", "lint:unused", "lint:css", "format:check"]:
        subprocess.run(["pnpm", command], check=True)
    host("validate")
    generate("schemas", "os/srv/site/schema", write=False)
