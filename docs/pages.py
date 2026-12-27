import graph


def front(title, lead):
    return ["---", "type: reference", "---", "", f"# {title}", "", lead, ""]


def cell(values):
    return ", ".join(f"`{value}`" for value in values) or "–"


def packages():
    rows = ["| Package | Version | Provides | Commands | Code |", "| --- | --- | --- | --- | --- |"]
    for id, item in sorted(graph.LOCKED.items()):
        rows.append(f"| `{id}` | {item['version']} | {cell(item.get('provides', []))} | {cell(item.get('commands', []))} | `{graph.home(id)}` |")
    return rows


def inventory():
    lines = front("What's in the system", "Drawn from the locks in `os/var/lib/pkgm/`, TypeScript imports and Cargo.")
    lines += ["## Packages", "", *packages(), "", "## Diagram", "", "```mermaid", graph.mermaid(graph.build()), "```", ""]
    return "\n".join(lines)
