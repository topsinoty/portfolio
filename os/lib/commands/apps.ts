import type { Invocation } from "~/lib/command";
import { decode, expandHome } from "~/lib/runtime/core";
import { parseDefinition } from "~/lib/runtime/pkgm";
import { appsDirectory, type AppGrants } from "~/lib/runtime/apps";

export function directory({ context }: Invocation) {
  return expandHome(appsDirectory, context.env["HOME"] ?? "/");
}

async function meaning({ context }: Invocation, name: string) {
  const text = decode(await context.fs.read(`/share/interfaces/${name}.toml`));

  return `  ${name}: ${parseDefinition(name, text).description}\n`;
}

export async function describe(input: Invocation, { read, write, uses }: AppGrants) {
  const interfaces = await Promise.all(uses.map(async (name) => meaning(input, name)));

  const paths = Object.entries({
    read,
    write,
  })
    .filter(([, values]) => values.length > 0)
    .map(([kind, values]) => `  ${kind}: ${values.join(", ")}\n`);

  return [...paths, ...interfaces].join("");
}
