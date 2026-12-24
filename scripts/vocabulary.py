from pathlib import Path

from rdflib import OWL, RDF, RDFS, SKOS, Graph, Namespace, URIRef

SOURCE = Path("docs/ontology.ttl")
TERMS = Namespace("https://topsinoty.com/ontology#")
DUL = Namespace("http://www.ontologydesignpatterns.org/ont/dul/DUL.owl#")


def load():
    graph = Graph()
    graph.parse(SOURCE)
    return graph


def terms(graph):
    return sorted(term for term in graph.subjects(RDF.type, OWL.Class) if isinstance(term, URIRef) and term.startswith(TERMS))


def label(graph, term):
    return str(graph.value(term, SKOS.prefLabel))


def incomplete(graph):
    found = []
    for term in terms(graph):
        name = term.removeprefix(TERMS)
        if not any(isinstance(parent, URIRef) and parent.startswith(DUL) for parent in graph.objects(term, RDFS.subClassOf)):
            found.append(f"{name}: no DUL superclass")
        found += [f"{name}: no {field}" for field, key in [("prefLabel", SKOS.prefLabel), ("definition", SKOS.definition)] if graph.value(term, key) is None]
    return found


def words(text):
    prose = "".join(text.split("`")[0::2]).lower()
    return " " + "".join(character if character.isalnum() else " " for character in prose) + " "


def hidden(graph):
    return [(str(word).lower(), label(graph, term)) for term in terms(graph) for word in graph.objects(term, SKOS.hiddenLabel)]


def misnamed(graph, paths):
    pairs = hidden(graph)
    found = []
    for path in paths:
        for number, line in enumerate(path.read_text().splitlines(), 1):
            spaced = words(line)
            found += [f"{path}:{number}: '{word}' stands for {preferred}" for word, preferred in pairs if f" {word} " in spaced]
    return found


def verify():
    graph = load()
    found = incomplete(graph) + misnamed(graph, sorted(Path("docs").rglob("*.md")))
    if found:
        raise ValueError("Docs vocabulary disagrees with the ontology:\n" + "\n".join(found))


if __name__ == "__main__":
    try:
        verify()
    except ValueError as error:
        raise SystemExit(str(error))
