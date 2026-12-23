import base64
import json
import os
import re
import subprocess
import tomllib
from pathlib import Path

from output import host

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


HEAD = """import { initSync, Classes } from "./native.js";
import image from "./image.json" with { type: "json" };

const native = { isReady: false };

function ready() {
  if (!native.isReady) {
    initSync({ module: Uint8Array.fromBase64(image) });
    native.isReady = true;
  }
}
"""

FACTORIES = """
export function createName(config) {
  ready();
  return new Class(config);
}

export function restoreName(state) {
  ready();
  return Class.restore(state);
}
"""


def instances(folder, declarations):
    found = re.findall(r"^export class (\w*)Instance\b", declarations, re.M)
    own = [prefix for prefix in found if (prefix == "Core") == (folder.name == "core")]
    return {("" if prefix == "Core" else prefix): f"{prefix}Instance" for prefix in own}


def entry(folder, declarations):
    pairs = instances(folder, declarations)
    factories = (FACTORIES.replace("Name", name).replace("Class", cls) for name, cls in pairs.items())
    return HEAD.replace("Classes", ", ".join(pairs.values())) + "".join(factories) if pairs else "export {};\n"


def bindings(folder):
    manifest = tomllib.loads((folder / "Cargo.toml").read_text())
    if "cdylib" not in manifest.get("lib", {}).get("crate-type", []):
        return
    binary = Path(os.environ.get("CARGO_TARGET_DIR", "target")) / TARGET / "release" / f"{manifest['package']['name'].replace('-', '_')}.wasm"
    output = folder / "build"
    if tomllib.loads((folder / "package.toml").read_text())["format"] == "component":
        return host("component", binary, env={**os.environ, "OUTPUT": str(output)})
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
    subprocess.run(
        ["cargo", "build", "--locked", "--target", TARGET, "--release"],
        env={**os.environ, "CARGO_ENCODED_RUSTFLAGS": "\x1f".join(flags)},
        check=True,
    )
    workspace = tomllib.loads(Path("Cargo.toml").read_text())["workspace"]
    for member in workspace["members"]:
        bindings(Path(member))


if __name__ == "__main__":
    build()
