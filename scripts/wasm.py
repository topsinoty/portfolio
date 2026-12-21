import base64
import json
import os
import subprocess
import tomllib
from pathlib import Path

TARGET = "wasm32-unknown-unknown"
TOOLS = Path("build/tools")
BINDGEN = TOOLS / "bin/wasm-bindgen"


def generator():
    packages = tomllib.loads(Path("Cargo.lock").read_text())["package"]
    version = next(p["version"] for p in packages if p["name"] == "wasm-bindgen")
    if BINDGEN.exists():
        found = subprocess.check_output([BINDGEN, "--version"], text=True).strip()
        if found == f"wasm-bindgen {version}":
            return
    subprocess.run([
        "cargo", "install", "wasm-bindgen-cli", "--locked", "--version", version,
        "--bin", "wasm-bindgen", "--root", TOOLS,
    ], check=True)


ENTRY = """import { initSync, Instance } from "./native.js";
import image from "./image.json" with { type: "json" };

const native = { isReady: false };

function ready() {
  if (!native.isReady) {
    initSync({ module: Uint8Array.fromBase64(image) });
    native.isReady = true;
  }
}

export function create(config) {
  ready();
  return new Instance(config);
}

export function restore(state) {
  ready();
  return Instance.restore(state);
}
"""

TYPES = """import { Instance } from "./native.js";

export type * from "./native.js";
export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
"""


def bindings(folder):
    manifest = tomllib.loads((folder / "Cargo.toml").read_text())
    if "cdylib" not in manifest.get("lib", {}).get("crate-type", []):
        return
    crate = manifest["package"]["name"].replace("-", "_")
    binary = Path("target") / TARGET / "release" / f"{crate}.wasm"
    output = folder / "build"
    subprocess.run([
        BINDGEN, binary, "--target", "web", "--omit-default-module-path",
        "--remove-name-section", "--remove-producers-section", "--ts-typed-array-buffers",
        "--out-dir", output, "--out-name", "native",
    ], check=True)
    data = (output / "native_bg.wasm").read_bytes()
    (output / "image.json").write_text(json.dumps(base64.b64encode(data).decode("ascii")))
    (output / "index.js").write_text(ENTRY)
    (output / "index.d.ts").write_text(TYPES)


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
