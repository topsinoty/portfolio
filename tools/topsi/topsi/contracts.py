"""The contracts an app may use: those the OS trusts, and those in the app's own folder."""

import json
import subprocess
from pathlib import Path

from topsi import release, wit
from topsi.system import Refused, fetched

TYPES = "types"


def shapes(*options):
    try:
        done = subprocess.run(["smithy", "ast", *options], capture_output=True, text=True, check=False)
    except FileNotFoundError as error:
        raise Refused("A contract of your own needs the Smithy CLI: https://smithy.io/2.0/guides/smithy-cli/cli_installation.html") from error
    if done.returncode:
        raise Refused(f"smithy ast failed:\n{done.stdout}{done.stderr}")
    return json.loads(done.stdout)["shapes"]


def own(folder):
    """The Smithy files the OS did not supply."""
    return [path for path in sorted(folder.glob("*.smithy")) if not any(line.startswith("namespace os.") for line in path.read_text().splitlines())]


class Contracts:
    def __init__(self, folder, system):
        self.folder, self.system, self.introduced = folder, system, {}
        self.files = {path.name: path.read_bytes() for path in own(folder)}
        if self.files:
            for entry, bundle, text in release.contracts(shapes("--no-config", str(folder))):
                if not entry["service"].startswith(release.SYSTEM):
                    self.introduced[entry["service"]] = (entry, bundle, text)
        self.catalog = [*system.catalog, *(entry for entry, _, _ in self.introduced.values())]

    def bundle(self, entry):
        found = self.introduced.get(entry["service"])
        return found[1] if found else self.system.bundle(entry)

    def operations(self, entry):
        service = json.loads(self.bundle(entry))["shapes"][entry["service"]]
        return [wit.local(operation["target"]) for operation in service["operations"]]

    def smithy(self, entries):
        """The Smithy files these need."""
        names = [TYPES, *(release.stem(entry) for entry in entries if entry["service"] not in self.introduced)]
        return {f"{name}.smithy": self.system.smithy(name) for name in names} | self.files

    def wit(self, entries):
        found = {f"deps/{TYPES}.wit": self.system.wit(TYPES)}
        for entry in entries:
            name, introduced = release.stem(entry), self.introduced.get(entry["service"])
            found[f"deps/{name}.wit"] = introduced[2] if introduced else self.system.wit(name)
        return found


def bring(source, folder):
    """Copy a Smithy file from a link or a path into an app's contracts, and name its service."""
    text = fetched(source)
    (folder / Path(source).name).write_bytes(text)
    lines = text.decode().splitlines()
    named = {word: line.split()[1] for word in ("namespace", "service") for line in lines if line.startswith(f"{word} ")}
    if len(named) != 2:
        raise Refused(f"{source} declares no service")
    return f"{named['namespace']}#{named['service']}"
