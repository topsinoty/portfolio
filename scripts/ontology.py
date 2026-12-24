import json
import subprocess
import tomllib
from pathlib import Path

SOURCE = Path("docs/ontology.toml")
TARGET = Path("docs/ontology.jsonld")
CATEGORIES = {"Agent", "Collection", "Description", "InformationObject", "PhysicalObject", "Process", "Quality", "Role", "Situation", "Workflow"}
LINKS = {"owner": "ownedBy", "part_of": "dul:isPartOf", "draws": "draws"}


def load():
    return tomllib.loads(SOURCE.read_text())


def node(key, term):
    item = {"@id": "ts:" + key, "@type": ["owl:NamedIndividual", "dul:" + term["category"]], "rdfs:label": term["label"], "skos:definition": term["definition"]}
    for field, name in LINKS.items():
        values = term.get(field, [])
        targets = [values] if isinstance(values, str) else values
        if targets:
            item[name] = [{"@id": "ts:" + target} for target in targets]
    for field in ["provides", "implements", "folders"]:
        if term.get(field):
            item[field] = term[field]
    return item


def generated(data):
    meta = data["ontology"]
    context = {"ts": meta["iri"], "@vocab": meta["iri"], "dul": meta["dul"], "owl": "http://www.w3.org/2002/07/owl#", "rdfs": "http://www.w3.org/2000/01/rdf-schema#", "skos": "http://www.w3.org/2004/02/skos/core#"}
    header = {"@id": meta["iri"], "@type": "owl:Ontology", "owl:imports": {"@id": meta["dul"].rstrip("#")}}
    graph = [header, *(node(key, term) for key, term in sorted(data["term"].items()))]
    return json.dumps({"@context": context, "@graph": graph}, indent=2, ensure_ascii=False) + "\n"


def write():
    TARGET.write_text(generated(load()))


def claims(terms, field):
    found = {}
    for key, term in terms.items():
        for value in term.get(field, []):
            found.setdefault(value, []).append(key)
    return found


def owners(files, terms):
    problems = []
    for path in files:
        matches = [(len(folder), key) for key, term in terms.items() for folder in term.get("folders", []) if path == folder or path.startswith(folder.rstrip("/") + "/")]
        longest = max((size for size, _ in matches), default=0)
        best = sorted(key for size, key in matches if size == longest)
        if len(best) != 1:
            problems.append(f"{path}: owned by {', '.join(best) or 'nothing'}")
    return problems


def packaged(terms):
    found = []
    for key, term in terms.items():
        for folder in term.get("folders", []):
            manifest = Path(folder, "package.toml")
            if folder.startswith("packages/") and manifest.exists():
                declared = set(tomllib.loads(manifest.read_text()).get("provides", []))
                claimed = set(term.get("provides", []))
                found += [f"{key}: {manifest} provides {name}, the ontology does not" for name in sorted(declared - claimed)]
                found += [f"{key}: the ontology provides {name}, {manifest} does not" for name in sorted(claimed - declared)]
    return found


def problems(data):
    terms = data["term"]
    found = [f"{key}: unknown category {term['category']}" for key, term in terms.items() if term["category"] not in CATEGORIES]
    for key, term in terms.items():
        for field in LINKS:
            values = term.get(field, [])
            found += [f"{key}: {field} names unknown term {value}" for value in ([values] if isinstance(values, str) else values) if value not in terms]
    interfaces = {path.stem for path in Path("os/share/interfaces").glob("*.toml")} - set(claims(terms, "implements"))
    found += packaged(terms)
    provided = claims(terms, "provides")
    found += [f"{name}: provided by {', '.join(provided.get(name, [])) or 'nothing'}" for name in sorted(interfaces) if len(provided.get(name, [])) != 1]
    found += [f"{name}: provided but has no definition" for name in sorted(set(provided) - interfaces)]
    listed = subprocess.run(["git", "ls-files", "--cached", "--others", "--exclude-standard", *data["ontology"]["scope"]], check=True, capture_output=True, text=True)
    found += owners(listed.stdout.splitlines(), terms)
    if not TARGET.exists() or TARGET.read_text() != generated(data):
        found.append(f"{TARGET} is stale, run pnpm ontology")
    return found


def verify():
    found = problems(load())
    if found:
        raise SystemExit("Ontology disagrees with the tree:\n" + "\n".join(found))
