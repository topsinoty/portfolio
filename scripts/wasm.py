import base64
import json
import os
import re
import subprocess
import tomllib
from pathlib import Path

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


def shared(path):
    core, text = Path("packages/core/build/native.d.ts").read_text(), path.read_text()
    found = [n for n in re.findall(r"export (?:type|interface) (\w+)", core)
             if re.search(rf"\b{n}\b", text) and not re.search(rf"export (?:type|interface) {n}\b", text)]
    if found:
        names = ", ".join(found)
        path.write_text(f'import type {{ {names} }} from "../../core/build/native.js";\n'
                        f"export type {{ {names} }};\n{text}")


def bindings(folder):
    manifest = tomllib.loads((folder / "Cargo.toml").read_text())
    if "cdylib" not in manifest.get("lib", {}).get("crate-type", []):
        return
    binary = Path("target") / TARGET / "release" / f"{manifest['package']['name'].replace('-', '_')}.wasm"
    output = folder / "build"
    subprocess.run([
        BINDGEN, binary, "--target", "web", "--omit-default-module-path",
        "--remove-name-section", "--remove-producers-section", "--ts-typed-array-buffers",
        "--out-dir", output, "--out-name", "native",
    ], check=True)
    image = base64.b64encode((output / "native_bg.wasm").read_bytes()).decode("ascii")
    (output / "image.json").write_text(json.dumps(image))
    shared(output / "native.d.ts")
    bindings = (output / "native.d.ts").read_text()
    name = next((name for name in ("Instance", "CoreInstance") if f"class {name}" in bindings), "")
    extra = ""
    extra_types = ""
    if "function parse_command(" in bindings:
        extra = ('import { parse_command } from "./native.js";\n'
                 'export function parseCommand(options, parameters) {\n'
                 '  ready();\n'
                 '  return parse_command(options, parameters);\n'
                 '}\n')
        extra_types = ('export declare function parseCommand(...args: '
                       'Parameters<typeof import("./native.js").parse_command>): '
                       'ReturnType<typeof import("./native.js").parse_command>;\n')
    (output / "index.js").write_text((ENTRY.replace("Instance", name) + extra) if name else "export {};\n")
    (output / "index.d.ts").write_text((TYPES.replace("Instance", name) + extra_types)
                                        if name else 'export type * from "./native.js";\n')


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
