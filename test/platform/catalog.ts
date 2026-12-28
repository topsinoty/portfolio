import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as z from "zod/mini";
import { createPlatform } from "~/boot/platform/platform";
import { nodeHost } from "./support/host.ts";

const contract = z.object({ service: z.string(), version: z.string(), pin: z.string() });
const catalog = z.array(z.extend(contract, { interface: z.string() }));
const prepared = z.object({ tag: z.literal("ok"), val: z.string() });
const event = z.object({ tag: z.literal("ok"), val: z.object({ cause: z.string() }) });
const payload = z.instanceof(Uint8Array);
const answer = z.object({ operation: z.optional(z.string()), payload });
const received = z.object({ tag: z.literal("ok"), val: answer });
const listed = z.object({ ok: z.object({ contracts: z.array(contract) }) });
const got = z.object({ ok: z.object({ bundle: z.string() }) });
const rejected = z.object({ reason: z.string() });
const failed = z.object({ err: z.object({ rejected }) });

type Triple = z.infer<typeof contract>;

function lexical(left: Triple, right: Triple) {
  const pairs = [
    [left.service, right.service],
    [left.version, right.version],
    [left.pin, right.pin],
  ];
  const [first = "", second = ""] = pairs.find(([one, other]) => one !== other) ?? [];

  return Number(first > second) - Number(first < second);
}

await test("S01: Catalog lists and returns pinned bundles offline, with no provider, route or grant", async () => {
  const entries = catalog.parse(
    JSON.parse(await readFile("os/share/contracts/catalog.json", "utf8")),
  );
  const host = await nodeHost();
  const platform = createPlatform(host);
  const image = new Uint8Array(await readFile("modules/catalog/build/artifact.wasm"));
  const domain = prepared.parse(await platform.prepare(image, "browser-component")).val;
  const encoder = new TextEncoder();

  async function call(thread: string, entry: string, input: unknown) {
    await platform.transfer(domain, entry, encoder.encode(JSON.stringify(input)), thread);
    assert.equal(event.parse(await platform.dispatch(50n, domain, thread)).val.cause, "exit");

    const reply = received.parse(await platform.receive(domain, thread)).val;

    assert.equal(reply.operation, undefined);

    return JSON.parse(new TextDecoder().decode(reply.payload));
  }

  assert.equal(event.parse(await platform.dispatch(50n, domain, "initial")).val.cause, "exit");

  const visible = listed.parse(await call("list", "os.catalog#List", {})).ok.contracts;
  const expected = entries
    .map(({ service, version, pin }) => ({ service, version, pin }))
    .toSorted(lexical);

  assert.deepEqual(visible, expected);

  for (const entry of entries) {
    const { service, version, pin } = entry;
    const bytes = Uint8Array.fromBase64(
      got.parse(await call(service, "os.catalog#Get", { contract: { service, version, pin } })).ok
        .bundle,
    );
    const name = entry.interface.split("/", 2)[1] ?? "";

    assert.equal(`sha256:${createHash("sha256").update(bytes).digest("hex")}`, pin);
    assert.deepEqual(
      bytes,
      new Uint8Array(await readFile(`os/share/contracts/bundles/${name}.json`)),
    );
  }

  const [first] = expected;

  assert.ok(first);

  const unknown = { contract: { ...first, pin: "sha256:00" } };
  const malformed = { contract: { ...first, service: "" } };

  assert.equal(
    failed.parse(await call("unknown", "os.catalog#Get", unknown)).err.rejected.reason,
    "MISSING",
  );
  assert.equal(
    failed.parse(await call("malformed", "os.catalog#Get", malformed)).err.rejected.reason,
    "INVALID",
  );
  await platform.discard(domain);
});
