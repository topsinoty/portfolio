import { format, resolveConfig } from "prettier";
import { z } from "zod";
import { encode } from "~/usr/lib/runtime/core";
import { contentSchemas } from "@packages/site-build";

export async function schemaFiles() {
  const options = await resolveConfig("package.json");

  const files = await Promise.all(
    Object.entries(contentSchemas).map(async ([name, contract]): Promise<[string, Uint8Array]> => {
      const filepath = `/${name}.json`;
      const schema = z.toJSONSchema(contract, { target: "draft-7" });

      const text = await format(JSON.stringify(schema), {
        ...options,
        filepath,
      });

      return [filepath, encode(text)];
    }),
  );

  return new Map(files);
}
