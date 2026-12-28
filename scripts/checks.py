"""Conformance checks that are commands rather than tests: each passes when its command exits 0."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

CHECKS = {
    "C01 C04 C05 C07 V03: contracts.py --check validates every Smithy file, generates the same files again and refuses a contract changed under a pinned version": [
        "python3",
        "scripts/contracts.py",
        "--check",
    ],
    "P07 F01 D01: host code lives only in os/boot, so no second host implementation decides packages or grants": [
        sys.executable,
        "-I",
        "scripts/boundary.py",
    ],
}


def checks():
    for name, command in CHECKS.items():
        done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
        yield name, done.returncode == 0
