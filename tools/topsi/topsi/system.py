"""Read what a running OS serves about itself: its profile and the contracts it trusts."""

import json
import tomllib
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

from topsi.release import stem

DEFAULT = "https://topsinoty.com/assets/system"


class Refused(Exception):
    """What the person running the command has to change."""


def fetched(address):
    try:
        if "://" not in address:
            return Path(address).read_bytes()
        with urlopen(address) as answer:
            return answer.read()
    except (HTTPError, URLError, FileNotFoundError) as error:
        raise Refused(f"There is nothing at {address}: {error}") from error


class System:
    def __init__(self, address):
        self.address = address.rstrip("/")
        self.catalog = json.loads(self.read("contracts/catalog.json"))

    def read(self, path):
        return fetched(f"{self.address}/{path}")

    def profile(self):
        return tomllib.loads(self.read("profile.toml").decode())["id"]

    def bundle(self, entry):
        return self.read(f"contracts/bundles/{stem(entry)}@{entry['version']}.json")

    def smithy(self, name):
        return self.read(f"contracts/smithy/{name}.smithy")

    def wit(self, name):
        return self.read(f"contracts/wit/deps/{name}.wit")
