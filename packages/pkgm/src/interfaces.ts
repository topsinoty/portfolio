import { parse } from "smol-toml";
import { z } from "zod";
import { identifier, interfaceName, isUnique } from "./schema.ts";

const type = z.string().min(1).max(80);

const method = z.strictObject({
  params: z.record(z.string(), type).optional(),
  result: type.optional(),
});

const definition = z.strictObject({
  name: identifier,
  version: z.string(),
  access: z.enum(["system", "open", "declared", "ask"]),
  description: z.string().min(1),
  exports: z.array(z.string().min(1)).refine(isUnique),
  methods: z.record(z.string(), method).default({}),
  events: z.record(z.string(), z.strictObject({ data: type })).default({}),
});

export type Definition = z.infer<typeof definition>;

export function parseDefinition(contract: string, text: string): Definition {
  const spec = definition.parse(parse(text));
  const [major = "", minor, ...extra] = spec.version.split(".");
  const name = `${spec.name}@${major}`;

  const isVersion =
    extra.length === 0 &&
    Number.isSafeInteger(Number(minor)) &&
    String(Number(minor)) === minor &&
    Number(minor) >= 0;

  if (!isVersion || name !== contract || !interfaceName.safeParse(name).success) {
    throw new Error(`INCOMPATIBLE: ${contract}`);
  }

  return spec;
}
