import { readFile, readdir } from "node:fs/promises";
import { componentEmbed, componentNew } from "@bytecodealliance/jco-transpile/wasm-tools";
import { encode } from "~/lib/runtime/core/text";
import { componentModule } from "~/lib/runtime/transpile";
import { nodeTranspiler } from "@tools/pkgm/transpiler";
import { emit } from "@tools/emit";

const [action = "", path = ""] = process.argv.slice(2);

function nest(source: string) {
  const lines = source.split("\n");
  const header = lines.findIndex((line) => line.startsWith("package "));

  const opened = `${lines[header]?.slice(0, -1) ?? ""} {`;

  return `${lines.with(header, opened).join("\n")}}\n`;
}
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
    const folder = path.slice(0, path.lastIndexOf("/") + 1);
    const names = await readdir(folder);
    const others = names.filter((name) => name.endsWith(".wit") && folder + name !== path);
    const nested = await Promise.all(
      others.map(async (name) => nest(await readFile(folder + name, "utf8"))),
    );
    const witSource = [await readFile(path, "utf8"), ...nested].join("\n");
    const component = await componentNew(await componentEmbed({ dummy: true, witSource }));
    const types = tools.generateTypes("index", { wit: { tag: "binary", val: component } });

    await emit(new Map(types.map(([name, bytes]) => [`/${name}`, bytes])));
    break;
  }

  default: {
    throw new Error(`Unknown operation ${action}`);
  }
}
