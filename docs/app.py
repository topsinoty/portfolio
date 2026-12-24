import sys
from pathlib import Path

import streamlit as st
from rdflib import OWL, RDFS, SKOS, URIRef

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "docs"))

import graph
import vocabulary

TYPES = ["concept", "reference", "task"]


def split(path):
    text = path.read_text()
    head, _, body = text.removeprefix("---\n").partition("\n---\n")
    fields = dict(line.split(": ", 1) for line in head.splitlines())
    return fields.get("type", "concept"), body


def slug(label):
    return label.lower().replace(" ", "-").replace(".", "-")


def linked(body, labels):
    pending = sorted(labels, key=len, reverse=True)
    lines = []
    for line in body.splitlines():
        if line.startswith(("#", "|")) or "](" in line:
            lines.append(line)
            continue
        parts = line.split("`")
        for index in range(0, len(parts), 2):
            for label in list(pending):
                at = parts[index].lower().find(label.lower())
                end = at + len(label)
                if at >= 0 and not parts[index][at - 1 : at].isalnum() and not parts[index][end : end + 1].isalnum():
                    parts[index] = parts[index][:at] + f"[{parts[index][at:end]}](/glossary#{slug(label)})" + parts[index][end:]
                    pending.remove(label)
        lines.append("`".join(parts))
    return "\n".join(lines)


@st.cache_resource
def ontology():
    return vocabulary.load()


def part_of(store, term):
    for parent in store.objects(term, RDFS.subClassOf):
        target = store.value(parent, OWL.someValuesFrom)
        if target is not None:
            yield vocabulary.label(store, target)


def topics():
    store = ontology()
    labels = [vocabulary.label(store, term) for term in vocabulary.terms(store)]
    docs = {path: split(path) for path in sorted((ROOT / "docs").rglob("*.md"))}
    kind = st.sidebar.radio("Type", TYPES)
    chosen = [path for path, (found, _) in docs.items() if found == kind]
    path = st.sidebar.radio("Topic", chosen, format_func=lambda item: item.relative_to(ROOT / "docs").as_posix())
    if path:
        st.markdown(linked(docs[path][1], labels))


def glossary():
    store = ontology()
    for term in vocabulary.terms(store):
        label = vocabulary.label(store, term)
        st.subheader(label, anchor=slug(label))
        st.write(str(store.value(term, SKOS.definition)))
        classes = [parent.removeprefix(vocabulary.DUL) for parent in store.objects(term, RDFS.subClassOf) if isinstance(parent, URIRef)]
        parts = list(part_of(store, term))
        st.caption(f"DUL: {', '.join(classes)}" + (f" · part of {', '.join(parts)}" if parts else ""))


def system():
    st.graphviz_chart(graph.dot(graph.build()))


if __name__ == "__main__":
    st.navigation([st.Page(topics, title="Topics"), st.Page(glossary, title="Glossary"), st.Page(system, title="System")]).run()
