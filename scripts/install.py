import hashlib
import json
import urllib.request
from pathlib import Path

ROOT = Path("node_modules/@packages")


def matches(data, item):
    return len(data) == item["size"] and hashlib.sha256(data).hexdigest() == item["sha256"]


def install():
    catalog = json.loads(Path("os/etc/catalog.json").read_text())["packages"]
    external = [item for item in catalog if not Path("packages", item["id"]).is_dir()]
    ids = [item["id"] for item in external]
    if len(ids) != len(set(ids)):
        raise ValueError("Only one version of each installed package can be catalogued")
    for item in external:
        target = ROOT / item["id"] / "index.js"
        if target.exists() and matches(target.read_bytes(), item):
            continue
        with urllib.request.urlopen(item["url"], timeout=60) as response:
            data = response.read()
        if not matches(data, item):
            raise ValueError(f"{item['id']}@{item['version']} does not match its pinned hash")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
