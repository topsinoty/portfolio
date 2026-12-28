"""Run the conformance tests and file each outcome as evidence under every rule its test names."""

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

from blocking import blocks
from browsers import suites
from checks import checks
from failures import covered
from rules import rules as every

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build" / "conformance"
RUST = re.compile(r"^test (\S+) \.\.\. (ok|FAILED)$")
NODE = re.compile(r"^\s*(ok|not ok) \d+ - (.+?)(?: # .*)?$")
RULE = re.compile(r"(?<![A-Za-z0-9])([A-Za-z]\d\d)(?=[^A-Za-z0-9]|$)")


def outcomes(command, pattern, passed, name_group, result_group):
    done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
    for line in done.stdout.splitlines():
        match = pattern.match(line)
        if match:
            yield match.group(name_group), match.group(result_group) == passed


def go():
    done = subprocess.run(["go", "test", "-json", "topsinoty.com/..."], cwd=ROOT, capture_output=True, text=True, check=False)
    events = [json.loads(line) for line in done.stdout.splitlines()]
    for event in events:
        if event.get("Test") and event["Action"] in ("pass", "fail"):
            yield event["Test"].removeprefix("Test_"), event["Action"] == "pass"


def collected():
    rust = outcomes(["cargo", "test", "--workspace", "--locked"], RUST, "ok", 1, 2)
    node = outcomes(
        ["node", "--import", "./config/modules.ts", "--test", "--test-timeout=60000", "--test-reporter=tap", "test/platform/*.ts", "test/services/*.ts"],
        NODE,
        "ok",
        2,
        1,
    )
    return [*rust, *go(), *node, *outcomes(suites(), NODE, "ok", 2, 1), *checks()]


def rules(name):
    return {found.upper() for found in RULE.findall(name.rsplit("::", 1)[-1])}


def record(results):
    records = {rule: {"status": "UNVERIFIED", "file": "", "sha256": ""} for rule in every()}
    head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True)
    OUT.mkdir(parents=True, exist_ok=True)
    for rule, entry in records.items():
        tests = [(name, ok) for name, ok in results if rule in rules(name)]
        if not tests:
            continue
        text = "".join(f"{'PASS' if ok else 'FAIL'} {name}\n" for name, ok in tests)
        evidence = OUT / f"{rule}.txt"
        evidence.write_text(text)
        entry.update(
            status="PASS" if all(ok for _, ok in tests) else "FAIL",
            file=evidence.name,
            sha256=hashlib.sha256(evidence.read_bytes()).hexdigest(),
        )
    path = OUT / "report.json"
    report = {"build": head.stdout.strip(), "profile": "browser-component", "reviewer": "", "records": records}
    path.write_text(json.dumps(report, indent=2) + "\n")
    return path


def main():
    results = collected()
    if not results:
        sys.exit("no test outcomes were read")
    results.append(("V02: each component in test/failures.toml has failure-injection tests that passed", covered(results)))
    path = record(results)
    results.append(("V04: removing one passing record or changing one evidence byte leaves the gate incomplete", blocks(path)))
    path = record(results)
    passed = sum(1 for entry in json.loads(path.read_text())["records"].values() if entry["status"] == "PASS")
    print(f"{len(results)} test outcomes; {passed} rules with passing evidence; report at {path.relative_to(ROOT)}")
    gate = subprocess.run(
        [sys.executable, "-B", "scripts/gate.py", str(path)], cwd=ROOT, capture_output=True, text=True, check=False
    )
    print(gate.stdout.strip() or gate.stderr.strip())


if __name__ == "__main__":
    main()
