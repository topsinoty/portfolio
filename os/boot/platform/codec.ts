import * as z from "zod/mini";

const traits = z.record(z.string(), z.unknown());
const reference = z.object({ target: z.string() });
const member = z.object({ target: z.string(), traits: z.optional(traits) });
const memberShapes = z.record(z.string(), member);
const shape = z.object({
  type: z.string(),
  members: z.optional(memberShapes),
  member: z.optional(member),
  input: z.optional(reference),
  output: z.optional(reference),
});

export const bundle = z.object({
  service: z.string(),
  version: z.string(),
  shapes: z.record(z.string(), shape),
});

const table = z.record(z.string(), z.string());

export const names = z.object({ operations: table, members: z.record(z.string(), table) });

export const introduced = z.extend(bundle, { interface: z.string(), names });

export type Bundle = z.infer<typeof bundle>;
export type Names = z.infer<typeof names>;

export interface Model {
  shapes: Bundle["shapes"];
  names: Names;
}
type Member = z.infer<typeof member>;

const record = z.record(z.string(), z.unknown());
const list = z.array(z.unknown());
function kind({ shapes }: Model, target: string) {
  const scalar = target.startsWith("smithy.api#") ? target.slice(11).toLowerCase() : undefined;

  return scalar ?? shapes[target]?.type ?? "unit";
}

export function sorted(target: string | undefined, { shapes }: Model) {
  const members = target === undefined ? {} : (shapes[target]?.members ?? {});

  return Object.entries(members).toSorted(([left], [right]) => (left < right ? -1 : 1));
}

export function isRequired(found: Member) {
  return Object.hasOwn(found.traits ?? {}, "smithy.api#required");
}

function field(model: Model, target: string, name: string) {
  return model.names.members[target]?.[name] ?? name;
}

export function toModel(model: Model, target: string, value: unknown): unknown {
  const found = model.shapes[target];

  switch (kind(model, target)) {
    case "blob": {
      return z.instanceof(Uint8Array).parse(value).toBase64();
    }
    case "long": {
      return Number(z.bigint().parse(value));
    }
    case "enum": {
      return Object.keys(found?.members ?? {}).find((name) => field(model, target, name) === value);
    }
    case "list": {
      return list.parse(value).map((item) => toModel(model, found?.member?.target ?? "", item));
    }
    case "structure": {
      return fields(model, target, record.parse(value), toModel);
    }
    default: {
      return value;
    }
  }
}

export function fromModel(model: Model, target: string, value: unknown): unknown {
  const found = model.shapes[target];

  switch (kind(model, target)) {
    case "blob": {
      return Uint8Array.fromBase64(z.string().parse(value));
    }
    case "long": {
      return BigInt(z.int().parse(value));
    }
    case "integer": {
      return z.int().parse(value);
    }
    case "string": {
      return z.string().parse(value);
    }
    case "boolean": {
      return z.boolean().parse(value);
    }
    case "enum": {
      return field(model, target, z.string().parse(value));
    }
    case "list": {
      return list.parse(value).map((item) => fromModel(model, found?.member?.target ?? "", item));
    }
    case "structure": {
      return fields(model, target, record.parse(value), fromModel);
    }
    default: {
      return value;
    }
  }
}

type Convert = typeof toModel;

function fields(model: Model, target: string, value: Record<string, unknown>, convert: Convert) {
  const out: Record<string, unknown> = {};
  const isOutward = convert === toModel;

  for (const [name, found] of sorted(target, model)) {
    const script = field(model, target, name);
    const item = value[isOutward ? script : name] ?? undefined;

    if (item !== undefined || isRequired(found)) {
      out[isOutward ? name : script] = convert(model, found.target, item);
    }
  }

  return out;
}
