import { readFile, writeFile, mkdir } from "node:fs/promises";
import { format, resolveConfig } from "prettier";
import { z } from "zod";
import { contentSchemas } from "../packages/site-build/src/index.ts";

const directory = "os/srv/site/schema";
const shouldWrite = process.argv.includes("--write");

if (shouldWrite) {
  await mkdir(directory, { recursive: true });
}

const options = await resolveConfig("package.json");

await Promise.all(
  Object.entries(contentSchemas).map(async ([name, contract]) => {
    const path = `${directory}/${name}.json`;
    const schema = z.toJSONSchema(contract, { target: "draft-7" });

    const bytes = await format(JSON.stringify(schema), {
      ...options,
      filepath: path,
    });

    if (shouldWrite) {
      await writeFile(path, bytes);
    }

    if ((await readFile(path, "utf8")) !== bytes) {
      throw new Error(`Stale JSON Schema: ${path}`);
    }
  }),
);
