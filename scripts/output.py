import json
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

NODE = ["node", "--import", "./config/modules.ts"]


def node(*args, data=None, **options):
    payload = json.dumps(data).encode() if data is not None else None
    subprocess.run([*NODE, *args], input=payload, check=True, **options)


def host(operation, *args, **options):
    node("os/boot/node/cli.ts", operation, *args, **options)


def transpile(operation, *args, **options):
    node("os/boot/node/component.ts", operation, *args, **options)


def publish(target, operation, *args, data=None):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_symlink() or (target.exists() and not target.is_dir()):
        raise ValueError(f"Refusing to replace {target}")
    with TemporaryDirectory(dir=target.parent) as temp:
        stage = Path(temp, "stage")
        previous = Path(temp, "previous")
        host(operation, *args, data=data, env={**os.environ, "OUTPUT": str(stage)})
        if target.exists():
            target.rename(previous)
        try:
            stage.rename(target)
        except OSError:
            if previous.exists():
                previous.rename(target)
            raise


def generate(operation, destination, *args, write, data=None):
    with TemporaryDirectory(dir=".") as temp:
        host(operation, *args, data=data, env={**os.environ, "OUTPUT": temp})
        for item in sorted(Path(temp).iterdir()):
            target = Path(destination, item.name)
            if write:
                target.parent.mkdir(parents=True, exist_ok=True)
                item.replace(target)
            elif not target.exists() or target.read_bytes() != item.read_bytes():
                raise ValueError(f"Stale generated file {target}")
