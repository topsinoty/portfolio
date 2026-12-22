import hashlib
import json
import tomllib
import urllib.request
from pathlib import Path

ROOT = Path("node_modules/@packages")


def matches(data, entry):
    return len(data) == entry["size"] and hashlib.sha256(data).hexdigest() == entry["sha256"]


def fetch(address):
    if not address.startswith("https://"):
        raise ValueError(f"Packages install only over https: {address}")
    with urllib.request.urlopen(address, timeout=60) as response:
        return response.read()


def current(folder, address):
    files = [folder / name for name in ("source", "release.json", "index.js")]
    if not all(path.is_file() for path in files) or files[0].read_text() != address:
        return False
    return matches(files[2].read_bytes(), json.loads(files[1].read_text()))


def install():
    sources = tomllib.loads(Path("os/etc/distro.toml").read_text()).get("sources", {})
    for name, address in sources.items():
        folder = ROOT / name
        if current(folder, address):
            continue
        record = fetch(address)
        entry = json.loads(record)
        if entry.get("id") != name:
            raise ValueError(f"{address} describes {entry.get('id')}, not {name}")
        data = fetch(entry["url"])
        if not matches(data, entry):
            raise ValueError(f"{name}@{entry['version']} does not match its release record")
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.js").write_bytes(data)
        (folder / "release.json").write_bytes(record)
        (folder / "source").write_text(address)
