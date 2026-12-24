import subprocess
import sys

import wasm
from contracts import write as write_contracts
from check import DOCS, check
from output import generate, host, node, publish
from source import identity


def main(args):
    if args == ["docs"]:
        return subprocess.run([*DOCS, "streamlit", "run", "docs/app.py", "--browser.gatherUsageStats", "false"], check=True)
    wasm.build()
    match args:
        case ["check"]:
            check()
        case ["build" | "dev" as task]:
            publish("dist", "build", data=identity())
            if task == "dev":
                host("serve")
        case ["start"]:
            host("serve")
        case ["sh", line]:
            host("sh", line)
        case ["package", tag]:
            publish("build/package", "package", tag)
        case ["contracts"]:
            write_contracts()
        case ["lock", *mode] if mode in ([], ["update"]):
            generate("lock", "os/var/lib/pkgm", *mode, write=True)
        case ["validate"]:
            host("validate")
        case ["system"]:
            node("test/system.ts", data=identity())
        case ["storage" | "site" as suite]:
            node(f"test/{suite}.ts")
        case _:
            raise ValueError('Expected a project command, e.g. pnpm sh "ls /"')


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
    except (ValueError, OSError) as error:
        sys.exit(str(error))
