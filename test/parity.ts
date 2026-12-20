import { logger } from "../packages/core/node/index.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { Page } from "playwright";
import { bundle } from "../packages/pkgm/node/index.ts";
import { folder, siteInputs } from "../os/boot/node/index.ts";
import { staticServer } from "../packages/site-worker/node/index.ts";
import { build, type BuildOptions } from "../packages/site-build/src/index.ts";
import { encode, type Files } from "../packages/core/src/index.ts";
import { forBrowsers } from "./browsers.ts";

const worker = await bundle("os/usr/lib/site/build/worker.ts");

const server = staticServer(
  new Map([
    ["/builder.js", worker],
    ["/index.html", encode("<title>Build parity</title>")],
  ]),
);

const options: BuildOptions = {
  profiles: "all",
  sourceDateEpoch: 1_750_000_000,
  releaseId: "f".repeat(64),
  origin: "https://example.test",
  base: "/",
  features: { system: true },
};

function pairs(files: Files) {
  return [...files].map(([path, value]) => ({
    path,
    bytes: [...value],
  }));
}

async function browserOutput(page: Page, files: Files): Promise<unknown> {
  return page.evaluate(
    async (task) => {
      const job = new Worker("/builder.js", { type: "module" });
      const input = new Map(task.files.map((file) => [file.path, new Uint8Array(file.bytes)]));

      try {
        return await new Promise<unknown>((resolve, reject) => {
          job.addEventListener("error", (event) => {
            reject(new Error(event.message));
          });

          job.addEventListener("message", (event: MessageEvent<unknown>) => {
            const value = event.data;

            if (
              !value ||
              typeof value !== "object" ||
              !("files" in value) ||
              !(value.files instanceof Map)
            ) {
              reject(new Error(JSON.stringify(value)));

              return;
            }

            const result: Array<{ path: string; bytes: Array<number> }> = [];

            for (const [path, bytes] of value.files) {
              if (typeof path !== "string" || !(bytes instanceof Uint8Array)) {
                reject(new Error("Invalid worker output"));

                return;
              }

              result.push({
                path,
                bytes: [...bytes],
              });
            }

            resolve(result);
          });

          job.postMessage({
            files: input,
            options: task.options,
          });
        });
      } finally {
        job.terminate();
      }
    },
    {
      options,
      files: pairs(files),
    },
  );
}

server.listen(0, "127.0.0.1");
await once(server, "listening");

try {
  const address = server.address();

  assert.ok(address && typeof address !== "string");
  const snapshot = siteInputs(await folder("os"));

  snapshot.set("/srv/site/assets/system-entry.js", await bundle("os/srv/site/entry.ts"));
  const result = await build(snapshot, options);

  assert.ok(result.ok, JSON.stringify(result.diagnostics));

  const origin = `http://127.0.0.1:${String(address.port)}`;

  await forBrowsers(async (browser, engine) => {
    const page = await browser.newPage();

    await page.goto(origin);
    assert.deepEqual(await browserOutput(page, snapshot), pairs(result.files));
    logger.info(engine.name(), browser.version(), result.files.size, "files identical to Node");
  });
} finally {
  server.close();
}
