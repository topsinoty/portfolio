import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ["os", "scripts"]


def run(*command):
    return json.loads(subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def owner(path):
    return "/".join(path.split("/")[:-1][:3])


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


def crates():
    found = run("cargo", "metadata", "--format-version", "1", "--no-deps")
    folders = {item["name"]: Path(item["manifest_path"]).parent.relative_to(ROOT).as_posix() for item in found["packages"]}
    return {(folders[item["name"]], folders[dependency["name"]]) for item in found["packages"] for dependency in item["dependencies"] if dependency["name"] in folders}


def build():
    edges = {(source, target, "imports") for source, target in imports() | crates() if source != target}
    return sorted(edges)


def mermaid(edges):
    named = sorted({name for source, target, _ in edges for name in (source, target)})
    ids = {name: f"n{index}" for index, name in enumerate(named)}
    shapes = [f'  {ids[name]}["{name}"]' for name in named]
    lines = [f"  {ids[source]} --> {ids[target]}" for source, target, _ in edges]
    return "\n".join(["flowchart LR", *shapes, *lines])


if __name__ == "__main__":
    print(f"{len(build())} edges")
