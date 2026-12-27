import * as z from "zod/mini";
import { type Model, fromModel, isRequired, sorted, toModel } from "~/boot/platform/codec";

const record = z.record(z.string(), z.unknown());
const variant = z.object({ tag: z.string(), val: z.unknown() });
const failures = { rejected: "os.types#Rejected", interrupted: "os.types#Interrupted" };
const failure = z.enum(["rejected", "interrupted"]);

export type Outcome = { tag: "ok"; val: unknown } | { tag: "err"; val: unknown };

export function operations(model: Model) {
  return Object.keys(model.shapes).filter((key) => model.shapes[key]?.type === "operation");
}

export function script(model: Model, id: string) {
  return model.names.operations[id] ?? id;
}

function io(model: Model, id: string, edge: "input" | "output") {
  return model.shapes[id]?.[edge]?.target;
}

export function encodeArguments(model: Model, id: string, values: ReadonlyArray<unknown>) {
  const members = sorted(io(model, id, "input"), model);
  const input = Object.fromEntries(
    members.flatMap(([name, member], index) => {
      const value = values[index];

      return value === undefined ? [] : [[name, toModel(model, member.target, value)]];
    }),
  );

  return new TextEncoder().encode(JSON.stringify(input));
}

export function decodeArguments(model: Model, id: string, payload: Uint8Array) {
  const input = record.parse(JSON.parse(new TextDecoder().decode(payload)));

  return sorted(io(model, id, "input"), model).map(([name, member]) => {
    const value = input[name] ?? undefined;

    if (value === undefined && isRequired(member)) {
      throw new TypeError(`${id} needs ${name}`);
    }

    return value === undefined ? undefined : fromModel(model, member.target, value);
  });
}

function wrap(model: Model, target: string | undefined, value: unknown) {
  const [only, ...rest] = sorted(target, model);

  if (!only || value === undefined) {
    return {};
  }

  return rest.length === 0
    ? { [only[0]]: toModel(model, only[1].target, value) }
    : toModel(model, target ?? "", value);
}

function unwrap(model: Model, target: string | undefined, value: Record<string, unknown>) {
  const [only, ...rest] = sorted(target, model);

  if (!only) {
    return undefined;
  }

  if (rest.length > 0) {
    return fromModel(model, target ?? "", value);
  }

  const single = value[only[0]];

  return single === undefined ? undefined : fromModel(model, only[1].target, single);
}

export function invalid(model: Model, id: string) {
  return encodeOutcome(model, id, {
    tag: "err",
    val: { tag: "rejected", val: { reason: "invalid" } },
  });
}

export function encodeOutcome(model: Model, id: string, outcome: Outcome) {
  if (outcome.tag === "err") {
    const error = variant.parse(outcome.val);
    const tag = failure.parse(error.tag);
    const body = { [tag]: toModel(model, failures[tag], error.val) };

    return new TextEncoder().encode(JSON.stringify({ err: body }));
  }

  const value = wrap(model, io(model, id, "output"), outcome.val);

  return new TextEncoder().encode(JSON.stringify({ ok: value }));
}

export function decodeOutcome(model: Model, id: string, payload: Uint8Array): Outcome {
  const outcome = record.parse(JSON.parse(new TextDecoder().decode(payload)));
  const error = record.safeParse(outcome["err"]);

  if (error.success) {
    const tag = failure.parse(Object.keys(error.data)[0]);

    return { tag: "err", val: { tag, val: fromModel(model, failures[tag], error.data[tag]) } };
  }

  return { tag: "ok", val: unwrap(model, io(model, id, "output"), record.parse(outcome["ok"])) };
}
