"""One app's folder: its manifest, its contracts and the WIT its language's tools read."""

import tomlkit

from topsi import component, folder, manifest, release
from topsi.contracts import Contracts, bring
from topsi.system import Refused

MANIFEST = "manifest.toml"
WORLD = "module"
KINDS = {"window": ("os.application#Application", {"os.display#Display": ["Draw", "Recall"]}), "command": ("os.program#Program", {}), "service": (None, {})}
LIMITS = {"memory-bytes": 16777216, "threads": 4, "outstanding-calls": 4}


class App:
    def __init__(self, path, system):
        self.path, self.system = path, system
        if not (path / MANIFEST).exists():
            raise Refused(f"{path / MANIFEST} does not exist. Run this in an app's folder, or make one with topsi new.")
        self.manifest = tomlkit.parse((path / MANIFEST).read_text())

    @property
    def contracts(self):
        return Contracts(self.path / "contracts", self.system)

    def add(self, wanted, actions, group="imports"):
        """Use a contract the OS has, or bring one from a .smithy file."""
        if wanted.endswith(".smithy"):
            wanted = bring(wanted, self.path / "contracts")
        contracts = self.contracts
        entry = manifest.current(contracts.catalog, wanted)
        offered = contracts.operations(entry)
        unknown = [action for action in actions if action not in offered]
        if unknown:
            raise Refused(f"{entry['service']} has no {', '.join(unknown)}. It has: {', '.join(offered)}")
        if manifest.named(entry) not in self.manifest[group]:
            self.manifest[group].append(manifest.named(entry))
        for need in ({"target": entry["service"], "action": action} for action in actions):
            if need not in self.manifest["needs"]:
                self.manifest["needs"].append(need)
        self.sync()

    def sync(self):
        """Move each contract to the version the system has, then write those contracts and their WIT."""
        contracts = self.contracts
        for group in manifest.GROUPS:
            for at, reference in enumerate(self.manifest.get(group, [])):
                entry = manifest.current(contracts.catalog, manifest.split(reference)[0])
                self.manifest[group][at] = manifest.named(entry)
        (self.path / MANIFEST).write_text(tomlkit.dumps(self.manifest))
        for name, files in self.generated(contracts).items():
            folder.match(self.path / name, files)

    def generated(self, contracts):
        entries = manifest.entries(self.manifest, contracts.catalog)
        world = f"package topsi:app;\n\n{manifest.world(WORLD, self.manifest, contracts.catalog)}"
        return {"contracts": contracts.smithy(entries), "wit": contracts.wit(entries) | {"world.wit": world.encode()}}

    def problems(self):
        contracts = self.contracts
        if any(folder.read(self.path / name) != files for name, files in self.generated(contracts).items()):
            yield "contracts/ or wit/ is not what the system has. Run topsi sync."
        offered = {entry["service"]: contracts.operations(entry) for entry in manifest.entries(self.manifest, contracts.catalog)}
        for need in self.manifest["needs"]:
            if need["action"] not in offered.get(need["target"], []):
                yield f"It needs {need['target']} {need['action']}, which no contract it imports has"
        for reference in manifest.references(self.manifest, "imports", "optional"):
            if not any(need["target"] == manifest.split(reference)[0] for need in self.manifest["needs"]):
                yield f"It imports {reference} and needs no action of it, so every call to it is refused"

    def pack(self, image):
        """The artifact of a built module, and its ID."""
        made = image.read_bytes()
        if component.kind(made) == "module":
            made = component.componentize(image, self.path / "wit", WORLD)
        described, contracts = self.manifest.unwrap(), self.contracts
        imports = manifest.entries(described, contracts.catalog, "imports", "optional")
        exports = manifest.entries(described, contracts.catalog, "exports")
        match(component.interfaces(made), imports, exports)
        optional, limits = described.pop("optional", []), described.pop("limits")
        described.pop("libraries", None)
        text = tomlkit.dumps(
            described
            | {
                "profile": self.system.profile(),
                "image-pin": release.pin(made),
                "imports": [{"alias": one["interface"], "optional": manifest.named(one) in optional, "contract": triple(one)} for one in imports],
                "exports": [triple(one) for one in exports],
                "limits": limits,
            }
        ).encode()
        introduced = [entry for entry in [*imports, *exports] if not entry["service"].startswith(release.SYSTEM)]
        bundles = [component.section("os-bundle", contracts.bundle(entry)) for entry in introduced]
        return b"".join([made, component.section("os-manifest", text), *bundles]), release.pin(text)


def triple(entry):
    return {key: entry[key] for key in ("service", "version", "pin")}


def match(found, imports, exports):
    wanted = [{entry["interface"] for entry in group} for group in (imports, exports)]
    for verb, built, declared in zip(("imports", "exports"), found, wanted, strict=True):
        if built - declared:
            raise Refused(f"The module {verb} {', '.join(sorted(built - declared))}, which {MANIFEST} does not declare")
        if declared - built:
            raise Refused(f"{MANIFEST} declares {', '.join(sorted(declared - built))}, which the module never {verb}")
