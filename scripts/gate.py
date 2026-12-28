"""V04: list every rule a report does not prove. A complete report still needs a person to review it."""

import hashlib
import json
import sys
from pathlib import Path

from rules import rules


def proven(folder, record):
    evidence = (folder / record.get("file", "")).resolve()
    inside = evidence.is_relative_to(folder.resolve()) and evidence.is_file()
    return record.get("status") == "PASS" and inside and hashlib.sha256(evidence.read_bytes()).hexdigest() == record["sha256"]


def missing(path):
    report = json.loads(path.read_text())
    unnamed = [field for field in ("build", "profile", "reviewer") if not report[field].strip()]
    return unnamed + [rule for rule in sorted(rules()) if not proven(path.parent, report["records"].get(rule, {}))]


if __name__ == "__main__":
    found = missing(Path(sys.argv[1]))
    if found:
        sys.exit("INCOMPLETE " + ", ".join(found))
    print("Every rule has evidence. A review is still required.")
