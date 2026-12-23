import { readFile } from "node:fs/promises";
import { componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { encode } from "~/lib/runtime/core/text";
import { componentModule } from "~/lib/runtime/transpile";
import { nodeTranspiler } from "~/boot/node/pkgm/transpiler";
import { emit } from "~/boot/node/emit";

const [action = "", path = ""] = process.argv.slice(2);
const tools = await nodeTranspiler();

switch (action) {
  case "module": {
    const input = await readFile(path);
    const component = await componentNew(input);
    const module = encode(componentModule(tools, component));

    await emit(
      new Map([
        ["/package.wasm", component],
        ["/index.js", module],
      ]),
    );

    break;
  }

  case "types": {
    const types = tools.generateTypes("index", {
      wit: {
        tag: "binary",
        val: await readFile(path),
      },
    });

    await emit(new Map(types.map(([name, bytes]) => [`/${name}`, bytes])));
    break;
  }

  default: {
    throw new Error(`Unknown operation ${action}`);
  }
}
