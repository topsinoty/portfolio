import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ["os", "scripts"]
TYPES = "os/share/interfaces/types/"
LOCKED = {item["id"]: item for kind in ["boot", "build"] for item in json.loads((ROOT / f"os/var/lib/pkgm/{kind}.lock").read_text())["packages"]}
PROVIDERS = {name: item["id"] for item in LOCKED.values() for name in item["provides"]}


def home(id):
    return f"modules/{id}" if (ROOT / "modules" / id).exists() else f"topsi-{id}"


def run(*command):
    return json.loads(subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def owner(path):
    if path.startswith(TYPES):
        name = path.removeprefix(TYPES).split("/")[0]
        return home(PROVIDERS[name]) if name in PROVIDERS else TYPES.rstrip("/")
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


def interfaces():
    edges = set()
    for id, item in LOCKED.items():
        edges |= {(home(id), name, "provides") for name in item.get("provides", [])}
        edges |= {(home(id), name, "requires") for name in item.get("requires", [])}
    return edges


def build():
    edges = {(source, target, "imports") for source, target in imports() | crates() if source != target}
    return sorted(edges | interfaces())


def mermaid(edges):
    named = sorted({name for source, target, _ in edges for name in (source, target)})
    ids = {name: f"n{index}" for index, name in enumerate(named)}
    shapes = [f'  {ids[name]}(["{name}"])' if "@" in name else f'  {ids[name]}["{name}"]' for name in named]
    arrows = {"imports": "-->", "provides": "==>", "requires": "-.->"}
    lines = [f"  {ids[source]} {arrows[kind]} {ids[target]}" for source, target, kind in edges]
    return "\n".join(["flowchart LR", *shapes, *lines])


if __name__ == "__main__":
    print(f"{len(build())} edges")
