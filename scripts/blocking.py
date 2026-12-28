"""V04: check that the gate blocks a claim when one passing record is removed or one evidence byte changes."""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GATE = ROOT / "spec" / "tools" / "gate.py"


def listed(report):
    done = subprocess.run([sys.executable, "-B", str(GATE), str(report)], capture_output=True, text=True, check=False)
    return done.returncode, set(done.stdout.removeprefix("INCOMPLETE ").strip().split(", "))


def removed(data, _):
    rule = next(rule for rule, record in data["records"].items() if record.get("status") == "PASS")
    data["records"][rule] = {}
    return rule


def altered(data, folder):
    rule, record = next((rule, record) for rule, record in data["records"].items() if record.get("status") == "PASS")
    evidence = folder / record["file"]
    evidence.write_bytes(evidence.read_bytes() + b" ")
    return rule


def blocked(report, change):
    with tempfile.TemporaryDirectory() as folder:
        copy = Path(folder) / "conformance"
        shutil.copytree(report.parent, copy)
        target = copy / report.name
        data = json.loads(target.read_text())
        rule = change(data, copy)
        target.write_text(json.dumps(data))
        before = listed(report)[1]
        code, after = listed(target)
        return code == 1 and rule not in before and rule in after


def blocks(report):
    return all(blocked(report, change) for change in (removed, altered))
