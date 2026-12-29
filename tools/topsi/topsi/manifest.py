"""Read what a manifest declares, and say what is wrong with it."""

from topsi.system import Refused

GROUPS = ("imports", "optional", "exports")
REQUIRED = ("name", "version", "imports", "exports", "needs", "limits")
LIMITS = ("memory-bytes", "threads", "outstanding-calls")


def named(entry):
    return f"{entry['service']}@{entry['version']}"


def split(reference):
    service, _, version = reference.rpartition("@")
    if not service:
        raise Refused(f"{reference} names no version. Write it as service@version.")
    return service, version


def current(catalog, wanted):
    """The contract a person means by os.files#Files, Files or files."""
    for entry in catalog:
        service = entry["service"]
        if wanted.lower() in (service.lower(), service.split("#")[1].lower()):
            return entry
    known = ", ".join(entry["service"] for entry in catalog)
    raise Refused(f"There is no contract {wanted}. There are: {known}")


def exact(catalog, reference):
    for entry in catalog:
        if named(entry) == reference:
            return entry
    entry = current(catalog, split(reference)[0])
    raise Refused(f"The system has {named(entry)} and not {reference}. Run topsi sync to move to it.")


def references(manifest, *groups):
    return [reference for group in groups or GROUPS for reference in manifest.get(group, [])]


def entries(manifest, catalog, *groups):
    missing = [key for key in REQUIRED if key not in manifest] + [key for key in LIMITS if key not in manifest.get("limits", {})]
    if missing:
        raise Refused(f"manifest.toml does not say {', '.join(missing)}")
    return [exact(catalog, reference) for reference in references(manifest, *groups)]


def world(name, manifest, catalog):
    """The WIT world of a module that declares this."""
    known = {named(entry): entry["interface"] for entry in catalog}
    imports = [*references(manifest, "imports", "optional"), *manifest.get("libraries", [])]
    lines = [*(f"    import {known[one]};" for one in imports), *(f"    export {known[one]};" for one in manifest["exports"])]
    return "\n".join([f"world {name} {{", *lines, "}", ""])
