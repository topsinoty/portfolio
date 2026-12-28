"""P07, F01: list TypeScript under os/ outside the host adapter in os/boot. Any such file fails the check."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOST = ROOT / "os" / "boot"


def outside():
    found = [*(ROOT / "os").rglob("*.ts"), *(ROOT / "os").rglob("*.tsx")]
    return sorted(path.relative_to(ROOT) for path in found if not path.is_relative_to(HOST))


if __name__ == "__main__":
    stray = outside()
    for path in stray:
        print(path)
    sys.exit(1 if stray else 0)
