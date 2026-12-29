"""Read every rule in docs/rules: its ID, what it requires and how it is accepted."""

import re
from pathlib import Path

RULES = Path("docs/rules")
ROW = re.compile(r"^\| [A-Z]\d\d ")


def rules():
    found = {}
    for page in sorted(RULES.glob("*.md")):
        for line in filter(ROW.match, page.read_text().splitlines()):
            rule, text, acceptance = [cell.strip() for cell in line.strip("|").split("|")]
            if rule in found or "MUST" not in text or not acceptance:
                raise ValueError(f"{page.name}: {rule} is repeated, binds nothing or has no acceptance check")
            found[rule] = text
    if not found:
        raise ValueError(f"{RULES} holds no rules")
    return found
