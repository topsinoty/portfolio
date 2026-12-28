"""V02: every component in test/failures.toml has its failure-injection tests, and each passed in this run."""

import tomllib
from pathlib import Path

MATRIX = Path(__file__).resolve().parents[1] / "test" / "failures.toml"


def covered(results):
    passed = {name.rsplit("::", 1)[-1] for name, ok in results if ok}
    components = tomllib.loads(MATRIX.read_text())
    return bool(components) and all(
        found["tests"] and all(test in passed for test in found["tests"]) for found in components.values()
    )
