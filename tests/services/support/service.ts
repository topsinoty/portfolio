import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import paths from "node:path";
import { test } from "node:test";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { exampleManifests } from "@scripts/build/wasm";
import { nodeHost } from "../../platform/support/host.ts";

const input = z.record(z.string(), z.unknown());
const prepared = z.object({ tag: z.literal("ok"), val: z.string() });
const event = z.object({ tag: z.literal("ok"), val: z.object({ cause: z.string() }) });
const answer = z.object({ operation: z.optional(z.string()), payload: z.instanceof(Uint8Array) });
const received = z.object({ tag: z.literal("ok"), val: answer });
const declared = z.object({ exports: z.array(z.string()) });

type Input = z.infer<typeof input>;
type Imports = Record<string, (value: Input) => unknown>;

interface Started {
  call: (operation: string, value?: Input, namespace?: string) => Promise<unknown>;
  stop: () => Promise<void>;
}

type Service = Started & { calls: Array<{ operation: string; input: Input }> };

export function ok(output: unknown = {}): unknown {
  return { ok: output };
}

export function called(...roles: ReadonlyArray<string>) {
  return { Origin: () => ok({ process: "p1", module: "m1", tick: 1, roles }) };
}

export function refused(reason: string): unknown {
  return { err: { rejected: { reason } } };
}

function encode(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value));
}

function decode(payload: Uint8Array): unknown {
  return JSON.parse(new TextDecoder().decode(payload));
}

async function start(path: string, namespace: string, imports: Imports): Promise<Service> {
  const platform = createPlatform(await nodeHost());
  const image = new Uint8Array(await readFile(path));
  const domain = prepared.parse(await platform.prepare([], image, "browser-component")).val;
  const calls: Array<{ operation: string; input: Input }> = [];
  const authority: { policy?: Started } = {};

  async function decided(value: Input) {
    authority.policy ??= await start("build/modules/libauthpol/artifact.wasm", "os.policy", {});

    return authority.policy.call("Check", value);
  }
  const threads = { next: 0 };

  async function dispatch(thread: string) {
    const { cause } = event.parse(await platform.dispatch(50n, domain, thread)).val;

    assert.notEqual(cause, "fault");

    return cause;
  }

  async function reply(thread: string) {
    const trapped = received.parse(await platform.receive(domain, thread)).val;
    const operation = trapped.operation ?? "";
    const value = input.parse(decode(trapped.payload));
    const serve = operation === "Check" ? decided : imports[operation];

    assert.ok(serve, `${namespace} called ${operation}, which this test does not offer`);

    if (operation !== "Origin" && operation !== "Check") {
      calls.push({ operation, input: value });
    }

    await platform.transfer(domain, undefined, encode(await serve(value)), thread);
  }

  async function run(thread: string): Promise<unknown> {
    let cause = await dispatch(thread);

    while (cause !== "exit") {
      if (cause === "trap") {
        await reply(thread);
      }

      cause = await dispatch(thread);
    }

    const { payload } = received.parse(await platform.receive(domain, thread)).val;

    return payload.length === 0 ? undefined : decode(payload);
  }

  await run("initial");

  return {
    calls,
    call: async (operation, value = {}, service = namespace) => {
      threads.next += 1;
      const thread = `call-${String(threads.next)}`;

      await platform.transfer(domain, `${service}#${operation}`, encode(value), thread);

      return run(thread);
    },
    stop: async () => {
      await platform.discard(domain);
      await authority.policy?.stop();
    },
  };
}

export async function contract(
  module: string,
  namespace: string,
  title: string,
  body: (open: (imports: Imports) => Promise<Service>) => Promise<void>,
) {
  const manifests = await exampleManifests();
  const twins = [];

  for (const manifest of manifests) {
    const { exports } = declared.parse(parse(await readFile(manifest, "utf8")));

    if (exports.some((reference) => reference.startsWith(`${namespace}#`))) {
      twins.push(paths.dirname(manifest));
    }
  }

  const builds = [
    { name: title, path: `build/modules/${module}/artifact.wasm` },
    ...twins.map((folder) => ({
      name: `${title} (${paths.basename(folder)})`,
      path: `${folder}/build/artifact.wasm`,
    })),
  ];

  for (const { name, path } of builds) {
    await test(name, async () => {
      const running: Array<Service> = [];

      try {
        await body(async (imports) => {
          const service = await start(path, namespace, imports);

          running.push(service);

          return service;
        });
      } finally {
        await Promise.all(running.map(async (service) => service.stop()));
      }
    });
  }
}
