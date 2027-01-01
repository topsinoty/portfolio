"""Read the contracts of this repository and of each fetched module as one model."""

from pathlib import Path

from topsi.contracts import shapes as read


def held(folder):
    return read("--no-config", str(folder))


def agreed():
    """Every contract: this repository's and those each fetched module owns, read as one model."""
    return dict(sorted(read(*map(str, sorted(Path("build/modules").glob("*/contracts")))).items()))
