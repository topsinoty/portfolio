import { z } from "zod";

import valid from "semver/functions/valid.js";
import { isFilePath } from "@packages/core";

const slug = z.string().slugify();

export const secureAddress = z.httpUrl().refine((value) => {
  const url = new URL(value);

  return url.protocol === "https:" && !url.username && !url.password;
});

export function isIdentifier(value: string): boolean {
  const first = value.charAt(0);

  const isLowercase = first >= "a" && first <= "z";

  return (
    isLowercase &&
    value.length <= 80 &&
    slug.parse(value) === value &&
    !["constructor", "prototype"].includes(value)
  );
}

export const identifier = z.string().refine(isIdentifier, "Expected a lowercase identifier");

function isMajor(value: string): boolean {
  const number = Number(value);

  return Number.isSafeInteger(number) && number > 0 && String(number) === value;
}

function isVersion(value: string): boolean {
  return valid(value) === value;
}

function isPair(value: string, isValid: (part: string) => boolean): boolean {
  const parts = value.split("@");

  return parts.length === 2 && isIdentifier(parts[0] ?? "") && isValid(parts[1] ?? "");
}

function isMemory(value: string): boolean {
  return value.endsWith("MB") && isMajor(value.slice(0, -2));
}

const version = z.string().refine(isVersion);
const selection = z.string().refine((value) => isPair(value, isVersion), "Expected id@version");

export const interfaceName = z
  .string()
  .refine((value) => isPair(value, isMajor), "Expected name@major");
export const isUnique = (values: ReadonlyArray<string>) => values.length === new Set(values).size;
const interfaces = z.array(interfaceName).max(64).refine(isUnique);

export const fileHash = z.hex().length(64).toLowerCase();
export const commitHash = z.hex().length(40).toLowerCase();
const text = z.string().trim().min(1).max(500);

const descriptor = z.strictObject({
  version,
  id: identifier,
  stub: z.boolean(),
  license: text,
  format: z.enum(["js-module", "js", "html", "wasm"]),
  entry: z.string().refine((path) => isFilePath(`/${path}`)),
  provides: interfaces,
  requires: interfaces,
  uses: interfaces,
  commands: z.array(identifier).max(64).refine(isUnique),
  memory: z.string().refine(isMemory),
});

export type Descriptor = z.infer<typeof descriptor>;

export const isApp = (value: Pick<Descriptor, "provides">) => value.provides.includes("app@1");

function isDescriptor(value: Descriptor): boolean {
  const hasAppRole = value.provides.length === 1 && value.commands.length > 0;

  const hasVersion = value.stub === (value.version === "0.0.1");

  return value.provides.length > 0 && hasVersion && (!isApp(value) || hasAppRole);
}

export const descriptorSchema = descriptor.refine(isDescriptor, "Inconsistent package metadata");
export const catalogEntrySchema = descriptor
  .extend({
    repo: text,
    commit: commitHash,
    url: secureAddress,
    size: z.int().positive().max(32_000_000),
    sha256: fileHash,
  })
  .refine(isDescriptor);
export type CatalogEntry = z.infer<typeof catalogEntrySchema>;
export const catalogSchema = z.strictObject({ packages: z.array(catalogEntrySchema) });
export const appSelectionSchema = z.strictObject({
  package: selection,
  command: identifier,
  route: z
    .string()
    .refine(
      (path) => path.startsWith("/apps/") && path.endsWith("/") && isIdentifier(path.slice(6, -1)),
    ),
  profiles: z.array(identifier).refine(isUnique),
  hidden: z.boolean(),
  name: text,
  description: text,
  storage: text,
  limits: text,
});
export const distroSchema = z.strictObject({
  core: z.array(selection),
  build: z.array(selection),
  apps: z.array(appSelectionSchema),
});
export type Distro = z.infer<typeof distroSchema>;
export type AppSelection = z.infer<typeof appSelectionSchema>;
export const lockSchema = z.strictObject({
  version: z.literal(1),
  kind: z.enum(["build", "browser"]),
  selection: fileHash,
  packages: z.array(catalogEntrySchema),
  apps: z.array(appSelectionSchema),
});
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
