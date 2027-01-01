"""Publish the host's remote in os/boot/site, take the system the site boots, and write from the contracts it carries
the model the docs read and the host's schemas.

oscli publishes the host's contracts, its profile with the pin of its types, the types, and a release of it all. Git
keeps the contracts and the releases as the record of every version."""

import json
import shutil
import subprocess
from pathlib import Path

import model
import schemas

HOST = Path("os/boot")
SITE = Path("os/srv")
SCHEMAS = Path("build/contracts")
MODEL = Path("build/model.json")


def main():
    subprocess.run(["oscli", "publish", "site"], cwd=HOST, check=True)
    subprocess.run(["oscli", "sync"], cwd=SITE, check=True)
    shapes = model.agreed()
    MODEL.parent.mkdir(exist_ok=True)
    MODEL.write_text(json.dumps(shapes, sort_keys=True, indent=2, ensure_ascii=False) + "\n")
    shutil.rmtree(SCHEMAS, ignore_errors=True)
    SCHEMAS.mkdir(parents=True)
    for name, data in schemas.files(shapes):
        (SCHEMAS / name).write_bytes(data)


if __name__ == "__main__":
    main()
