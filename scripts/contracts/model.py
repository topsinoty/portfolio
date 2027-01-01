"""Read the contracts of this repository and of each fetched module as one model."""

from pathlib import Path

from topsi.contracts import shapes as read


def held(folder):
    return read("--no-config", str(folder))


def sources():
    """One file of each contract: the owner's here, or the first module that holds it."""
    found = {}
    for folder in (Path("modules/boot"), Path("os/boot"), *sorted(Path("build/modules").glob("*/contracts"))):
        for path in sorted(folder.rglob("*.smithy")):
            found.setdefault(path.name, path)
    return found.values()


def agreed():
    """Every contract: this repository's and those each fetched module owns, read as one model."""
    return dict(sorted(read(*map(str, sorted(Path("build/modules").glob("*/contracts")))).items()))
