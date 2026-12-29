"""Run the test suites and file each outcome under every rule its test names. Exits 1 on a failed test or an unproven rule."""

import json
import re
import subprocess
import sys
import tomllib
from pathlib import Path

from rules import rules

OUT = Path("build/conformance")
RUST = re.compile(r"^test (?P<name>\S+) \.\.\. (?P<outcome>ok|FAILED|ignored)")
TAP = re.compile(r"^\s*(?P<outcome>ok|not ok) \d+ - (?P<name>.+?)(?P<skipped> # (?:SKIP|TODO).*)?$")
RULE = re.compile(r"(?<![A-Za-z0-9])([A-Za-z]\d\d)(?=[^A-Za-z0-9]|$)")
NODE = ["node", "--import", "./config/modules.ts", "--test", "--test-timeout=60000", "--test-reporter=tap"]
CONTRACTS = "C01 C04 C05 C07 V03: the contracts are valid, and none changed under a pinned version"
MODULES = [
    ["cargo", "test", "--workspace", "--locked"],
    ["go", "test", "-json", "topsinoty.com/..."],
    [*NODE, "--test-concurrency=2", "tests/platform/*.ts", "tests/services/*.ts"],
]
BROWSER = [*NODE, "--test-concurrency=1", "tests/browser/*.ts"]


def outcomes(line, tool):
    if tool == "go":
        event = json.loads(line)
        if event.get("Test") and event["Action"] in ("pass", "fail", "skip"):
            yield event["Test"].removeprefix("Test_"), event["Action"] == "pass"
        return
    found = (RUST if tool == "cargo" else TAP).match(line)
    if found:
        yield found["name"].rsplit("::", 1)[-1], found["outcome"] == "ok" and not found.groupdict().get("skipped")


def run(command, name=None):
    done = subprocess.run(command, capture_output=True, text=True, check=False)
    results = [] if name else [found for line in done.stdout.splitlines() for found in outcomes(line, command[0])]
    results.append((name or " ".join(command), done.returncode == 0))
    if done.returncode:
        print(done.stdout + done.stderr)
    return results


def released():
    for path in sorted(Path("build/modules").glob("*/tests.tap")):
        for line in path.read_text().splitlines():
            yield from outcomes(line, "tap")


def injected(results):
    passed = {name for name, ok in results if ok}
    components = tomllib.loads(Path("tests/failures.toml").read_text()).values()
    return all(found["tests"] and passed.issuperset(found["tests"]) for found in components)


def recorded(results):
    records = {rule: {"status": "UNVERIFIED", "tests": []} for rule in rules()}
    for name, ok in results:
        for rule in {found.upper() for found in RULE.findall(name)} & records.keys():
            records[rule]["tests"].append(f"{'PASS' if ok else 'FAIL'} {name}")
    for record in records.values():
        if record["tests"]:
            record["status"] = "PASS" if all(test.startswith("PASS") for test in record["tests"]) else "FAIL"
    return records


def unproven(records):
    return sorted(rule for rule in rules() if records.get(rule, {}).get("status") != "PASS")


def main():
    results = run(["uv", "run", "--quiet", "--project", "tools/topsi", "--locked", "scripts/contracts/contracts.py"], CONTRACTS)
    for command in [["pnpm", "build"], *MODULES, BROWSER]:
        results += run(command)
    results += released()
    results.append(("V02: each component in tests/failures.toml has failure-injection tests that passed", injected(results)))
    proven = recorded(results)
    proven.pop(next(rule for rule, record in proven.items() if record["status"] == "PASS"))
    results.append(("V04: a removed record leaves the evidence incomplete", len(unproven(proven)) > len(unproven(recorded(results)))))
    records = recorded(results)
    build = subprocess.run(["git", "describe", "--always", "--dirty", "--abbrev=40"], capture_output=True, text=True, check=True)
    report = {"build": build.stdout.strip(), "profile": "browser-component", "reviewer": "", "records": records}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    failed = [name for name, ok in results if not ok]
    print(f"{len(results)} outcomes, {len(records) - len(unproven(records))} of {len(records)} rules proven: {OUT}/report.json")
    print("A person still has to review whether the evidence proves each rule.")
    if failed or unproven(records):
        sys.exit(f"INCOMPLETE. Failed: {failed}. Unproven: {unproven(records)}")


if __name__ == "__main__":
    main()
