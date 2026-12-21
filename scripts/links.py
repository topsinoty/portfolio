import hashlib
import platform
import subprocess
import sys
import tarfile
import urllib.request
from pathlib import Path

version = "0.24.2"
directory = "lychee-x86_64-unknown-linux-musl"
tarball = Path(f"build/lychee-v{version}.tar.gz")
archive_hash = "73657a111819a30c47c08352896796f23d64e4eb2b3ed39b6d32149241566fc5"
executable_hash = "5c44b077feb43359fb7ad0fd60452e33e1ed8a7bfdbfe6fdad029a020252943b"
local = Path("build/lychee")
limit = 64_000_000


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def lychee():
    if sys.platform != "linux" or platform.machine() != "x86_64":
        found = subprocess.run(["lychee", "--version"], capture_output=True, text=True, check=True)
        if found.stdout.strip() != f"lychee {version}":
            sys.exit(f"Install Lychee {version}")
        return "lychee"

    if not local.exists():
        local.parent.mkdir(exist_ok=True)
        if not tarball.exists():
            address = f"https://github.com/lycheeverse/lychee/releases/download/lychee-v{version}/{directory}.tar.gz"
            with urllib.request.urlopen(address) as response:
                data = response.read(limit + 1)
            if len(data) > limit or hashlib.sha256(data).hexdigest() != archive_hash:
                sys.exit("Lychee archive checksum mismatch")
            tarball.write_bytes(data)
        if digest(tarball) != archive_hash:
            sys.exit("Lychee archive checksum mismatch")
        with tarfile.open(tarball) as archive:
            local.write_bytes(archive.extractfile(f"{directory}/lychee").read())
        local.chmod(0o755)

    if digest(local) != executable_hash:
        sys.exit("Lychee executable checksum mismatch")

    return str(local)


mode = ["--exclude-all-private", "--max-retries", "2"] if "--online" in sys.argv else ["--offline"]
pages = [str(path) for path in Path("dist").rglob("*.html")]

result = subprocess.run([
    lychee(), *mode, "--no-progress", "--include-fragments=full",
    "--index-files", "index.html", "--root-dir", str(Path("dist").resolve()), *pages,
])
sys.exit(result.returncode)
