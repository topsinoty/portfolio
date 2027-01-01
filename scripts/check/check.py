"""The gate for every change: build, check what only reads files side by side, then test and check links."""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

LIMITS = {"scripts/**/*.py": 100, "tools/*/src/**/*.rs": 300, "modules/**/*.go": 300, "tools/**/*.go": 300}
GO = "config/golangci.yaml"
OUTSIDE = ("/adapters", "topsinoty.com/os/share/contracts", "topsi-lib/go/types")
DOCS = ["uv", "run", "--no-project", "--with-requirements", "scripts/docs/requirements.txt", "--"]
NODE = ["node", "--import", "./config/modules.ts", "--test", "--test-timeout=60000"]
SUITES = [
    ["cargo", "test", "--workspace", "--locked"],
    ["go", "test", "topsinoty.com/..."],
    [*NODE, "--test-concurrency=2", "tests/platform/*.ts", "tests/services/*.ts"],
]


def sizes():
    for pattern, limit in LIMITS.items():
        for path in Path().glob(pattern):
            lines = path.read_text().splitlines()
            if len(lines) > limit:
                yield f"{path} exceeds {limit} lines"
            if path.suffix == ".go" and any(line.lstrip().startswith("//") and not line.startswith("//go:") for line in lines):
                yield f"{path} holds a comment"


def layout():
    for path in Path("modules").glob("*/**/*.go"):
        part, source = path.parts[1], path.read_text()
        reached = {line.split('"')[1].split("/")[2] for line in source.splitlines() if '"topsinoty.com/modules/' in line}
        if "test" not in path.parts and reached - {part}:
            yield f"{path} imports another module instead of its contract"
        if "core" in path.parts[2:-1] and any(outside in source for outside in OUTSIDE):
            yield f"{path} reaches out of the core"
    for inner in Path("modules").glob("*/*/"):
        if inner.name == inner.parent.name and not (inner.parent / "test").is_dir():
            yield f"{inner} has no Go test: move its files into {inner.parent}"


def modules():
    listed = subprocess.run(["go", "work", "edit", "-json"], capture_output=True, text=True, check=True)
    folders = [use["DiskPath"] for use in json.loads(listed.stdout)["Use"]]
    return [f"{folder}/..." for folder in folders if not folder.startswith("./os/")]


def ignored():
    """Each project's own .gitignore, which Prettier reads from that project's folder, and Prettier's own list."""
    listed = subprocess.run(["git", "ls-files", "--", ".gitignore", "**/.gitignore"], capture_output=True, text=True, check=True)
    return [word for path in [*listed.stdout.split(), "config/prettierignore"] for word in ("--ignore-path", path)]


def readers():
    go = modules()
    pnpm = ["pnpm", "exec"]
    return [
        [*DOCS, "mkdocs", "build", "--strict", "--quiet"],
        ["cargo", "fmt", "--all", "--check"],
        ["cargo", "clippy", "--workspace", "--all-targets", "--locked", "--", "-D", "warnings"],
        ["go", "vet", *go],
        ["golangci-lint", "fmt", "--diff", "--config", GO, *go],
        ["golangci-lint", "run", "--config", GO, *go],
        [*pnpm, "tsc", "--noEmit"],
        [*pnpm, "eslint", "--config", "config/eslint.ts", "--max-warnings", "0", "."],
        [*pnpm, "knip", "--config", "config/knip.json", "--no-progress"],
        [*pnpm, "stylelint", "--config", "config/stylelint.json", "os/**/*.css", "--max-warnings", "0"],
        [*pnpm, "prettier", *ignored(), "--check", "."],
    ]


def links():
    pages = [str(path) for path in Path("dist").rglob("*.html")]
    options = ["--offline", "--no-progress", "--include-fragments=full", "--index-files", "index.html"]
    return ["lychee", *options, "--root-dir", str(Path("dist").resolve()), *pages]


def run(command):
    """Run a command and return its name and whether it passed, showing its output when it failed."""
    done = subprocess.run(command, capture_output=True, text=True, check=False)
    if done.returncode:
        print(done.stdout + done.stderr)
    return [(" ".join(command), done.returncode == 0)]


def require(results):
    failed = [name for name, ok in results if not ok]
    if failed:
        sys.exit("Failed: " + ", ".join(failed))


def main():
    require([(problem, False) for problem in [*sizes(), *layout()]])
    require(run(["pnpm", "build"]))
    with ThreadPoolExecutor(6) as pool:
        require([result for results in pool.map(run, readers()) for result in results])
    for command in SUITES:
        require(run(command))
    require(run(links()))
    print("Every check passed.")


if __name__ == "__main__":
    main()
