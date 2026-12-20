import assert from "node:assert/strict";
import { test } from "node:test";
import { link, listeners, mirror, publish } from "../src/index.ts";

void test("a mirror holds the latest published snapshot and stops when the port closes", async () => {
  const { port1, port2 } = new MessageChannel();
  const changes = listeners<[]>();
  let count = 0;
  const server = link(port1);

  publish(server, {
    snapshot: () => count,
    subscribe: changes.add,
  });

  const view = await mirror<number>(link(port2));
  const { promise, resolve } = Promise.withResolvers<undefined>();

  assert.equal(view.state(), 0);

  view.subscribe(() => {
    resolve(undefined);
  });

  count = 2;
  changes.emit();
  await promise;
  assert.equal(view.state(), 2);
  server.close();
  assert.equal(changes.hasListeners(), false);
});
