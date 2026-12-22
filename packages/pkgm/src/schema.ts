import { z } from "zod";
import { create, type Metadata } from "../build/index.js";

const validator = create({});

function isNativeValid(kind: string, value: unknown): boolean {
  const effects = validator.step({
    type: "validate",
    value: JSON.stringify(value),
    kind,
  });

  const effect = effects[0];

  return effect?.type === "validated" && effect.valid;
}

export const secureAddress = z.string().refine((value) => isNativeValid("secureAddress", value));

export function isIdentifier(value: string): boolean {
  return isNativeValid("identifier", value);
}

export const identifier = z.string().refine(isIdentifier, "Expected a lowercase identifier");

export const interfaceName = z.string().refine((value) => isNativeValid("interfaceName", value));
export const isUnique = (values: ReadonlyArray<string>) => isNativeValid("unique", values);

export const fileHash = z.string().refine((value) => isNativeValid("fileHash", value));
export const commitHash = z.string().refine((value) => isNativeValid("commitHash", value));
export type { AppSelection, CatalogEntry, Descriptor, Distro, Lock } from "../build/index.js";

function metadata<T>(kind: string, select: (item: Metadata) => T | undefined) {
  return z.json().transform((input, context): T => {
    const [effect] = validator.step({
      kind,
      type: "parse",
      value: JSON.stringify(input),
    });

    const parsed = effect?.type === "parsed" ? select(effect.item) : undefined;

    if (parsed === undefined) {
      context.addIssue({
        code: "custom",
        message: `Invalid ${kind}`,
      });

      return z.NEVER;
    }

    return parsed;
  });
}

export const descriptorSchema = metadata("descriptor", (item) =>
  "descriptor" in item ? item.descriptor : undefined,
);
export const catalogEntrySchema = metadata("catalogEntry", (item) =>
  "catalogEntry" in item ? item.catalogEntry : undefined,
);
export const catalogSchema = z.strictObject({ packages: z.array(catalogEntrySchema) });
export const appSelectionSchema = metadata("appSelection", (item) =>
  "appSelection" in item ? item.appSelection : undefined,
);
export const distroSchema = metadata("distro", (item) =>
  "distro" in item ? item.distro : undefined,
);
export const lockSchema = metadata("lock", (item) => ("lock" in item ? item.lock : undefined));
export const installPlanSchema = z.array(z.tuple([z.string(), z.string()]));

export const type = z.string().min(1).max(80);

export const method = z.strictObject({
  params: z.record(z.string(), type).optional(),
  result: type.optional(),
});

export const definition = z.strictObject({
  name: identifier,
  version: z.string(),
  access: z.enum(["system", "open", "declared", "ask"]),
  description: z.string().min(1),
  exports: z.array(z.string().min(1)).refine(isUnique),
  methods: z.record(z.string(), method).default({}),
  events: z.record(z.string(), z.strictObject({ data: type })).default({}),
});
export type Definition = z.infer<typeof definition>;

export function isValidDefinition(contract: string, value: Definition): boolean {
  return isNativeValid("definition", {
    contract,
    spec: value,
  });
}
