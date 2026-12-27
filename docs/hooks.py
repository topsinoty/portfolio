import sys
from pathlib import Path

from mkdocs.structure.files import File
from rdflib import OWL, RDFS, SKOS, URIRef

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "docs"))

graph = __import__("graph")
vocabulary = __import__("vocabulary")
pages = __import__("pages")

GENERATED = {"glossary.md", "system.md"}
SPEC = ["README.md", "CORE.md", "SERVICES.md", "DEPLOYMENT.md", "REFERENCE.md"]


def slug(label):
    return label.lower().replace(" ", "-").replace(".", "-")


def part_of(store, term):
    for parent in store.objects(term, RDFS.subClassOf):
        target = store.value(parent, OWL.someValuesFrom)
        if target is not None:
            yield vocabulary.label(store, target)


def glossary():
    store = vocabulary.load()
    lines = ["---", "type: reference", "---", "", "# Glossary", "", "Generated from `ontology.ttl`.", ""]
    for term in vocabulary.terms(store):
        label = vocabulary.label(store, term)
        classes = [parent.removeprefix(vocabulary.DUL) for parent in store.objects(term, RDFS.subClassOf) if isinstance(parent, URIRef) and parent.startswith(vocabulary.DUL)]
        parts = list(part_of(store, term))
        lines += [f"## {label}", "", str(store.value(term, SKOS.definition)), "", f"*DUL: {', '.join(classes)}*" + (f" · part of {', '.join(parts)}" if parts else ""), ""]
    return "\n".join(lines)


def linked(markdown, labels, target):
    pending = sorted(labels, key=len, reverse=True)
    lines = []
    fenced = False
    for line in markdown.splitlines():
        fenced ^= line.startswith("```")
        if fenced or line.startswith(("#", "|", "---")) or "](" in line:
            lines.append(line)
            continue
        parts = line.split("`")
        for index in range(0, len(parts), 2):
            for label in list(pending):
                at = parts[index].lower().find(label.lower())
                end = at + len(label)
                if at >= 0 and not parts[index][at - 1 : at].isalnum() and not parts[index][end : end + 1].isalnum():
                    parts[index] = parts[index][:at] + f"[{parts[index][at:end]}]({target}#{slug(label)})" + parts[index][end:]
                    pending.remove(label)
        lines.append("`".join(parts))
    return "\n".join(lines)


def on_files(files, config):
    files.append(File.generated(config, "glossary.md", content=glossary()))
    files.append(File.generated(config, "system.md", content=pages.inventory()))
    for path in SPEC:
        files.append(File.generated(config, f"spec/{path}", content=(ROOT / "spec" / path).read_text()))
    return files


def on_page_markdown(markdown, page, config, files):
    if page.file.src_uri in GENERATED or page.file.src_uri.startswith(("examples/", "spec/")):
        return markdown
    store = vocabulary.load()
    target = "../" * page.file.src_uri.count("/") + "glossary.md"
    return linked(markdown, [vocabulary.label(store, term) for term in vocabulary.terms(store)], target)
