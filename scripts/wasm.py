import base64
import json
import os
import subprocess
import tomllib
from pathlib import Path

from bindgen import entry
from output import transpile

TARGET = "wasm32-unknown-unknown"
TOOLS = Path("build/tools")
BINDGEN = TOOLS / "bin/wasm-bindgen"

def generator():
    packages = tomllib.loads(Path("Cargo.lock").read_text())["package"]
    version = next(p["version"] for p in packages if p["name"] == "wasm-bindgen")
    if BINDGEN.exists() and subprocess.check_output([BINDGEN, "--version"], text=True).strip() == f"wasm-bindgen {version}":
        return
    subprocess.run([
        "cargo", "install", "wasm-bindgen-cli", "--locked", "--version", version,
        "--bin", "wasm-bindgen", "--root", TOOLS,
    ], check=True)


def component(folder):
    return tomllib.loads((folder / "package.toml").read_text())["format"] == "component"


def bindings(folder):
    manifest = tomllib.loads((folder / "Cargo.toml").read_text())
    if "cdylib" not in manifest.get("lib", {}).get("crate-type", []):
        return
    binary = Path(os.environ.get("CARGO_TARGET_DIR", "target")) / TARGET / "release" / f"{manifest['package']['name'].replace('-', '_')}.wasm"
    output = folder / "build"
    if component(folder):
        return transpile("module", binary, env={**os.environ, "OUTPUT": str(output)})
    subprocess.run([
        BINDGEN, binary, "--target", "web", "--omit-default-module-path",
        "--remove-name-section", "--remove-producers-section", "--ts-typed-array-buffers",
        "--out-dir", output, "--out-name", "native",
    ], check=True)
    image = base64.b64encode((output / "native_bg.wasm").read_bytes()).decode("ascii")
    (output / "image.json").write_text(json.dumps(image))
    (output / "index.js").write_text(entry(folder, (output / "native.d.ts").read_text()))


def build():
    generator()
    registry = Path(os.environ.get("CARGO_HOME", Path.home() / ".cargo"))
    flags = [f"--remap-path-prefix={registry}=/cargo", f"--remap-path-prefix={Path.cwd()}=/src"]
    folders = [Path(member) for member in tomllib.loads(Path("Cargo.toml").read_text())["workspace"]["members"]]
    names = {folder: tomllib.loads((folder / "Cargo.toml").read_text())["package"]["name"] for folder in folders}
    separate = [["-p", names[folder]] for folder in folders if component(folder)]
    shared = ["--workspace", *(arg for pair in separate for arg in ("--exclude", pair[1]))]
    for selection in [shared, *separate]:
        subprocess.run(
            ["cargo", "build", "--locked", "--target", TARGET, "--release", *selection],
            env={**os.environ, "CARGO_ENCODED_RUSTFLAGS": "\x1f".join(flags)},
            check=True,
        )
    for folder in folders:
        bindings(folder)


if __name__ == "__main__":
    build()
