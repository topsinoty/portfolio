import subprocess
import sys
from pathlib import Path

from contracts import verify
from output import host, node

DOCS = ["uv", "run", "--no-project", "--with-requirements", "docs/requirements.txt", "--"]


def check():
    for path in [*Path("scripts").glob("*.py"), *Path("docs").glob("*.py"), *Path("packages").glob("*/src/**/*.rs")]:
        limit = 100 if path.suffix == ".py" else 300
        if len(path.read_text().splitlines()) > limit:
            raise ValueError(f"{path} exceeds {limit} lines")
    bad = sorted(path for path in Path("packages").rglob("*.ts") if "build" not in path.parts)
    if bad:
        raise ValueError("packages hold no TypeScript: " + ", ".join(map(str, bad)))
    verify()
    subprocess.run([*DOCS, "python", "scripts/vocabulary.py"], check=True)
    subprocess.run(["python3", "docs/graph.py"], check=True)
    subprocess.run(["cargo", "fmt", "--all", "--check"], check=True)
    subprocess.run(["cargo", "clippy", "--workspace", "--all-targets", "--locked", "--", "-D", "warnings"], check=True)
    subprocess.run(["cargo", "test", "--workspace", "--locked", "--quiet"], check=True)
    for command in ["typecheck", "lint", "lint:unused", "lint:css", "format:check"]:
        subprocess.run(["pnpm", command], check=True)
    host("validate")
