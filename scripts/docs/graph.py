import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ["os", "scripts"]
MODULE = "topsinoty.com/"


def run(*command):
    return json.loads(subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def owner(path):
    return "/".join(path.split("/")[:-1][:3])


def part(path):
    return "/".join(path.split("/")[: 5 if path.startswith("os/share") else 2])


def imports():
    found = run("node_modules/.bin/depcruise", *SOURCES, "--no-config", "--ts-config", "tsconfig.json", "--do-not-follow", "node_modules", "--output-type", "json")
    edges = set()
    for module in found["modules"]:
        if module["source"].startswith("node_modules"):
            continue
        for dependency in module["dependencies"]:
            target = dependency["resolved"]
            if target.startswith(("os/", "scripts/", "modules/")):
                edges.add((owner(module["source"]), owner(target)))
    return edges


def packages():
    done = subprocess.run(["go", "list", "-tags", "tinygo.wasm", "-f", "{{.ImportPath}} {{join .Imports \" \"}}", f"{MODULE}..."], cwd=ROOT, check=True, capture_output=True, text=True)
    for line in done.stdout.splitlines():
        source, *targets = [path.removeprefix(MODULE) for path in line.split() if path.startswith(MODULE)]
        yield from ((part(source), part(target)) for target in targets)


def build():
    edges = {(source, target, "imports") for source, target in imports() | set(packages()) if source != target}
    return sorted(edges)


def mermaid(edges):
    named = sorted({name for source, target, _ in edges for name in (source, target)})
    ids = {name: f"n{index}" for index, name in enumerate(named)}
    shapes = [f'  {ids[name]}["{name}"]' for name in named]
    lines = [f"  {ids[source]} --> {ids[target]}" for source, target, _ in edges]
    return "\n".join(["flowchart LR", *shapes, *lines])


def inventory():
    lines = ["---", "type: reference", "---", "", "# What's in the system", "", "Drawn from TypeScript and Go imports.", ""]
    return "\n".join([*lines, "## Diagram", "", "```mermaid", mermaid(build()), "```", ""]) + "\n"
