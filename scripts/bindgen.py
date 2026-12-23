import re

HEAD = """import { initSync, Classes } from "./native.js";
import image from "./image.json" with { type: "json" };

const native = { isReady: false };

function ready() {
  if (!native.isReady) {
    initSync({ module: Uint8Array.fromBase64(image) });
    native.isReady = true;
  }
}
"""

FACTORIES = """
export function createName(config) {
  ready();
  return new Class(config);
}

export function restoreName(state) {
  ready();
  return Class.restore(state);
}
"""


def instances(folder, declarations):
    found = re.findall(r"^export class (\w*)Instance\b", declarations, re.M)
    own = [prefix for prefix in found if (prefix == "Core") == (folder.name == "core")]
    return {("" if prefix == "Core" else prefix): f"{prefix}Instance" for prefix in own}


def entry(folder, declarations):
    pairs = instances(folder, declarations)
    factories = (FACTORIES.replace("Name", name).replace("Class", cls) for name, cls in pairs.items())
    return HEAD.replace("Classes", ", ".join(pairs.values())) + "".join(factories) if pairs else "export {};\n"
