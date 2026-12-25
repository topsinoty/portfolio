import json
import subprocess
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ["os", "tools"]
TYPES = "os/share/interfaces/types/"
PROVIDERS = {name: item["id"] for kind in ["boot", "build"] for item in json.loads((ROOT / f"os/var/lib/pkgm/{kind}.lock").read_text())["packages"] for name in item["provides"]}


def run(*command):
    return json.loads(subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def owner(path):
    if path.startswith(TYPES):
        name = path.removeprefix(TYPES).split("/")[0]
        return "packages/" + PROVIDERS[name] if name in PROVIDERS else TYPES.rstrip("/")
    return "/".join(path.split("/")[:-1][:3])


def imports():
    found = run("node_modules/.bin/depcruise", *SOURCES, "--no-config", "--ts-config", "tsconfig.json", "--do-not-follow", "node_modules", "--output-type", "json")
    edges = set()
    for module in found["modules"]:
        if module["source"].startswith("node_modules"):
            continue
        for dependency in module["dependencies"]:
            target = dependency["resolved"]
            if target.startswith(("os/", "tools/", "packages/")):
                edges.add((owner(module["source"]), owner(target)))
    return edges


def crates():
    found = run("cargo", "metadata", "--format-version", "1", "--no-deps")
    folders = {item["name"]: Path(item["manifest_path"]).parent.relative_to(ROOT).as_posix() for item in found["packages"]}
    return {(folders[item["name"]], folders[dependency["name"]]) for item in found["packages"] for dependency in item["dependencies"] if dependency["name"] in folders}


def interfaces():
    edges = set()
    for manifest in sorted((ROOT / "packages").glob("*/package.toml")):
        declared = tomllib.loads(manifest.read_text())
        folder = manifest.parent.relative_to(ROOT).as_posix()
        edges |= {(folder, name, "provides") for name in declared.get("provides", [])}
        edges |= {(folder, name, "requires") for name in declared.get("requires", [])}
    return edges


def build():
    edges = {(source, target, "imports") for source, target in imports() | crates() if source != target}
    return sorted(edges | interfaces())


def dot(edges):
    named = sorted({name for source, target, _ in edges for name in (source, target)})
    shapes = [f'  "{name}" [shape={"ellipse" if "@" in name else "box"}];' for name in named]
    styles = {"imports": "solid", "provides": "bold", "requires": "dashed"}
    lines = [f'  "{source}" -> "{target}" [style={styles[kind]}];' for source, target, kind in edges]
    return "\n".join(["digraph system {", "  rankdir=LR;", *shapes, *lines, "}"])


if __name__ == "__main__":
    print(f"{len(build())} edges")
