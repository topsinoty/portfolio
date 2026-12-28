"""U01, U02, D01–D03: build dist/ and name the command that runs the browser suites against it in Chromium."""

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def suites():
    subprocess.run(["pnpm", "build"], cwd=ROOT, capture_output=True, check=True)
    return ["node", "--import", "./config/modules.ts", "--test", "--test-concurrency=1", "--test-reporter=tap", "test/browser/*.ts"]
