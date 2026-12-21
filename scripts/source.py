import stat
import subprocess
from pathlib import Path


def git(*args):
    return subprocess.check_output(["git", *args]).decode().removesuffix("\n")


def identity():
    tracked = {}
    local = {}
    for entry in git("ls-files", "-z", "--stage").split("\0"):
        if not entry:
            continue
        header, name = entry.split("\t", 1)
        mode, digest, stage = header.split()
        if stage != "0":
            raise ValueError(f"Unresolved conflict in {name}")
        tracked[name] = f"{mode} {digest}"

    modified = git("ls-files", "-z", "--modified", "--deduplicate")
    added = git("ls-files", "-z", "--others", "--exclude-standard", "--", "os", "packages")
    files = {}
    for name in filter(None, (modified + added).split("\0")):
        try:
            mode = Path(name).lstat().st_mode
        except FileNotFoundError:
            tracked.pop(name, None)
            continue
        if not stat.S_ISREG(mode):
            raise ValueError(f"Unsupported source file {name}")
        files[name] = "100755" if mode & stat.S_IXUSR else "100644"

    if files:
        hashes = git("hash-object", "--no-filters", "--", *files).splitlines()
        for (name, mode), digest in zip(files.items(), hashes, strict=True):
            target = tracked if name in tracked else local
            target[name] = f"{mode} {digest}"

    commit = git("rev-parse", "HEAD")
    return {
        "commit": commit,
        "sourceDateEpoch": int(git("show", "-s", "--format=%ct", commit)),
        "tracked": tracked,
        "local": local,
    }


def package_commits():
    if git("status", "--porcelain", "--", "packages"):
        raise ValueError("Commit package sources before pinning Git IDs")
    commits = {}
    for manifest in Path("packages").glob("*/package.toml"):
        folder = manifest.parent
        inputs = [manifest, folder / "src"]
        if (folder / "Cargo.toml").exists():
            inputs.extend([folder / "Cargo.toml", "Cargo.toml", "Cargo.lock", "rust-toolchain.toml"])
        commits[folder.name] = git("log", "-1", "--format=%H", "--", *inputs)
    return commits
