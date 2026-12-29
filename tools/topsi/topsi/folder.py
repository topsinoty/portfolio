"""Make a folder hold exactly the given files, writing only those that differ, so an editor watching it keeps its place."""


def read(folder):
    return {path.relative_to(folder).as_posix(): path.read_bytes() for path in folder.rglob("*") if path.is_file()}


def match(folder, files):
    held = read(folder)
    for path in held.keys() - files.keys():
        (folder / path).unlink()
    for path, data in files.items():
        if held.get(path) != data:
            (folder / path).parent.mkdir(parents=True, exist_ok=True)
            (folder / path).write_bytes(data)
    for path in sorted(folder.rglob("*"), reverse=True):
        if path.is_dir() and not any(path.iterdir()):
            path.rmdir()
