"""V03: compare the specification with the release it revises, so no public change is silent."""

import csv
import json
import sys
from pathlib import Path

SPEC = Path(__file__).resolve().parents[1] / "spec"
BASELINE = SPEC / "releases" / "0.4.0"


def namespaces(path):
    shapes = json.loads(path.read_text())["shapes"]
    grouped = {}
    for shape_id, shape in shapes.items():
        grouped.setdefault(shape_id.split("#", 1)[0], {})[shape_id] = shape
    return grouped


def version(shapes):
    return next((shape.get("version") for shape in shapes.values() if shape.get("type") == "service"), None)


def rules(path):
    with path.open(newline="") as table:
        return {row[0]: row[2] for row in csv.reader(table) if row and row[0] != "id"}


def differences():
    text = (SPEC / "README.md").read_text()
    return text.split("## Differences from 0.4.0", 1)[-1].split("\n## ", 1)[0]


def problems():
    before, after, noted = namespaces(BASELINE / "os.json"), namespaces(SPEC / "dist" / "os.json"), differences()
    for name in sorted(before.keys() | after.keys()):
        old, new = before.get(name, {}), after.get(name, {})
        service = next((shape_id for shape_id, shape in new.items() if shape.get("type") == "service"), name)
        if old == new:
            continue
        if new and (version(new) is None or version(new) == version(old)):
            yield f"{name} changed without a new version"
        if service not in noted:
            yield f"{service} changed without an entry in Differences from 0.4.0"
    old_rules, new_rules = rules(BASELINE / "requirements.csv"), rules(SPEC / "conformance" / "requirements.csv")
    for rule, text in old_rules.items():
        if rule not in new_rules:
            yield f"{rule} was removed"
        elif new_rules[rule] != text and f"rule {rule}" not in noted:
            yield f"{rule} changed without an entry in Differences from 0.4.0"
    for rule in sorted(new_rules.keys() - old_rules.keys()):
        if f"rule {rule}" not in noted:
            yield f"{rule} was added without an entry in Differences from 0.4.0"


if __name__ == "__main__":
    found = list(problems())
    print("\n".join(found))
    sys.exit(1 if found else 0)
