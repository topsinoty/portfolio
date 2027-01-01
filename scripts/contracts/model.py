"""Read the contracts the host owns and those each fetched module owns as one model."""

import json
import subprocess
from pathlib import Path


def agreed():
    folders = sorted(map(str, Path("build/modules").glob("*/contracts")))
    done = subprocess.run(["smithy", "ast", *folders], stdout=subprocess.PIPE, text=True, check=True)
    return dict(sorted(json.loads(done.stdout)["shapes"].items()))
