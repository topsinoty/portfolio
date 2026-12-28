import graph


def front(title, lead):
    return ["---", "type: reference", "---", "", f"# {title}", "", lead, ""]


def inventory():
    lines = front("What's in the system", "Drawn from TypeScript and Go imports.")
    lines += ["## Diagram", "", "```mermaid", graph.mermaid(graph.build()), "```", ""]
    return "\n".join(lines)
