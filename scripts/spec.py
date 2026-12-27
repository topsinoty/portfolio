import subprocess
import sys
from pathlib import Path

ROOT = Path("spec")
DERIVED = ["dist/core.json", "dist/os.json", "CORE-API.md", "REFERENCE.md", "CORE.md", "conformance/requirements.csv", "conformance/template.json"]
CHECKS = [
    ["smithy", "validate", "core"],
    ["smithy", "validate", "core", "services"],
    ["smithy", "diff", "--old", "core", "--new", "dist/core.json"],
    ["smithy", "validate", "dist/os.json"],
]
GENERATORS = [
    ("dist/core.json", ["smithy", "ast", "core"]),
    ("dist/os.json", ["smithy", "ast", "core", "services"]),
    ("", [sys.executable, "-B", "tools/reference.py", "--core"]),
    ("", [sys.executable, "-B", "tools/reference.py"]),
    ("", [sys.executable, "-B", "tools/matrix.py"]),
    ("", [sys.executable, "-B", "tools/assemble.py"]),
]


def run(command):
    return subprocess.run(command, cwd=ROOT, check=True, capture_output=True).stdout


def regenerate():
    before = {path: (ROOT / path).read_bytes() for path in DERIVED}
    for target, command in GENERATORS:
        output = run(command)
        if target:
            (ROOT / target).write_bytes(output)
    return [path for path in DERIVED if (ROOT / path).read_bytes() != before[path]]


def main():
    for command in CHECKS:
        run(command)
    changed = regenerate()
    if changed:
        sys.exit("spec/ derived files were out of date and are now regenerated: " + ", ".join(changed))
    run([sys.executable, "-B", "tools/selftest.py"])


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(f"{' '.join(error.cmd)} failed:\n{error.stdout.decode()}{error.stderr.decode()}")
