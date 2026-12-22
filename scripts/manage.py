import subprocess
import sys

import wasm
from contracts import write as write_contracts
from install import install
from check import check
from output import generate, host, node, publish
from source import git, identity, package_commits


def main(args):
    wasm.build()
    install()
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
            publish("build/package", "package", tag, git("rev-parse", "HEAD"))
        case ["contracts"]:
            write_contracts()
        case ["lock"]:
            generate("lock", "os/etc", write=True, data=package_commits())
        case ["validate"]:
            host("validate")
        case ["system"]:
            node("test/system.ts", data=identity())
        case ["storage" | "site" | "parity" as suite]:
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
