import { readFile } from "node:fs/promises";
import * as z from "zod/mini";

const project = z.object({ version: z.string() });

export async function releaseIdOf() {
  return project.parse(JSON.parse(await readFile("package.json", "utf8"))).version;
}
