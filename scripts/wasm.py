import os
import subprocess
import tomllib
from pathlib import Path

from output import transpile

TARGET = "wasm32-unknown-unknown"


def build():
    registry = Path(os.environ.get("CARGO_HOME", Path.home() / ".cargo"))
    flags = [f"--remap-path-prefix={registry}=/cargo", f"--remap-path-prefix={Path.cwd()}=/src"]
    folders = [Path(member) for member in tomllib.loads(Path("Cargo.toml").read_text())["workspace"]["members"]]
    target = Path(os.environ.get("CARGO_TARGET_DIR", "target")) / TARGET / "release"
    for folder in folders:
        name = tomllib.loads((folder / "Cargo.toml").read_text())["package"]["name"]
        subprocess.run(
            ["cargo", "build", "--locked", "--target", TARGET, "--release", "-p", name],
            env={**os.environ, "CARGO_ENCODED_RUSTFLAGS": "\x1f".join(flags)},
            check=True,
        )
        binary = target / f"{name.replace('-', '_')}.wasm"
        transpile("module", binary, env={**os.environ, "OUTPUT": str(folder / "build")})


if __name__ == "__main__":
    build()
