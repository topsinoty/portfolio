"""Write wit/ for the module in the current folder, from the Smithy files it owns, those of the contracts it calls and what it declares."""

import sys
import tomllib
from pathlib import Path

import bindings
import contracts
import folder


def described():
    [declared] = [path for path in map(Path, ("manifest.toml", "world.toml")) if path.exists()]
    return tomllib.loads(declared.read_text())


def main():
    name, *sources = sys.argv[1:]
    files, catalog = contracts.generate(contracts.model(*map(str, Path().glob("*.smithy")), *sources))
    declared, known = described(), bindings.interfaces(catalog)
    used = [*declared["imports"], *declared.get("libraries", []), *declared["exports"]]
    missing = [reference for reference in used if reference not in known]
    if missing:
        sys.exit(f"No Smithy file here defines {', '.join(missing)}")
    deps = {"deps/types.wit"} | {f"deps/{known[reference].split('/')[1].split('@')[0]}.wit" for reference in used}
    found = {path: files[f"wit/{path}"] for path in deps}
    world = f"package topsinoty:{name};\n\n{bindings.world(name, declared, known)}"
    folder.match(Path("wit"), found | {"world.wit": world.encode()})


if __name__ == "__main__":
    main()
