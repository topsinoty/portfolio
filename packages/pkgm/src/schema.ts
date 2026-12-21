import { z } from "zod";
import { create } from "../build/index.js";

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

const version = z.string().refine((value) => isNativeValid("version", value));

const selection = z
  .string()
  .refine((value) => isNativeValid("selection", value), "Expected id@version");

export const interfaceName = z.string().refine((value) => isNativeValid("interfaceName", value));
export const isUnique = (values: ReadonlyArray<string>) => isNativeValid("unique", values);
const interfaces = z.array(interfaceName).refine(isUnique);

export const fileHash = z.string().refine((value) => isNativeValid("fileHash", value));
export const commitHash = z.string().refine((value) => isNativeValid("commitHash", value));
const text = z.string().trim().min(1).max(500);

const descriptor = z.strictObject({
  version,
  id: identifier,
  stub: z.boolean(),
  license: text,
  format: z.enum(["js-module", "js", "html", "wasm"]),
  entry: z.string().refine((path) => isNativeValid("entry", path)),
  provides: interfaces,
  requires: interfaces,
  uses: interfaces,
  commands: z.array(identifier).refine(isUnique),
  memory: z.string().refine((value) => isNativeValid("memory", value)),
});

export type Descriptor = z.infer<typeof descriptor>;

export const isApp = (value: Pick<Descriptor, "provides">) => value.provides.includes("app@1");

export const descriptorSchema = descriptor.refine(
  (value) => isNativeValid("descriptor", value),
  "Inconsistent package metadata",
);
export const catalogEntrySchema = descriptor
  .extend({
    repo: text,
    commit: commitHash,
    url: secureAddress,
    size: z.number(),
    sha256: fileHash,
  })
  .refine((value) => isNativeValid("catalogEntry", value));
export type CatalogEntry = z.infer<typeof catalogEntrySchema>;
export const catalogSchema = z.strictObject({ packages: z.array(catalogEntrySchema) });
export const appSelectionSchema = z
  .strictObject({
    package: selection,
    command: identifier,
    route: z.string().refine((path) => isNativeValid("appRoute", path)),
    profiles: z.array(identifier).refine(isUnique),
    hidden: z.boolean(),
    name: text,
    description: text,
    storage: text,
    limits: text,
  })
  .refine((value) => isNativeValid("appSelection", value));
export const distroSchema = z
  .strictObject({
    core: z.array(selection),
    build: z.array(selection),
    apps: z.array(appSelectionSchema),
  })
  .refine((value) => isNativeValid("distro", value));
export type Distro = z.infer<typeof distroSchema>;
export type AppSelection = z.infer<typeof appSelectionSchema>;
export const lockSchema = z
  .strictObject({
    version: z.literal(1),
    kind: z.enum(["build", "browser"]),
    selection: fileHash,
    packages: z.array(catalogEntrySchema),
    apps: z.array(appSelectionSchema),
  })
  .refine((value) => isNativeValid("lock", value));
export const installPlanSchema = z.array(z.tuple([z.string(), z.string()]));
export type Lock = z.infer<typeof lockSchema>;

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
