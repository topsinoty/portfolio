import { logger } from "../packages/foundation/node/index.ts";
import { mkdir, writeFile } from "node:fs/promises";
import paths from "node:path";
import { build } from "../packages/site-build/src/index.ts";
import { bundle, folder, git, siteInputs } from "./tooling/index.ts";

const snapshot = siteInputs(await folder("os"));

snapshot.set("/srv/site/assets/system-entry.js", await bundle("os/srv/site/entry.ts"));

const result = await build(snapshot, {
  profiles: "all",
  sourceDateEpoch: Number(await git("show", "-s", "--format=%ct", "HEAD")),
  releaseId: await git("rev-parse", "HEAD"),
  origin: "http://127.0.0.1:4390",
  base: "/",
  features: { system: true },
});

if (!result.ok) {
  throw new Error(JSON.stringify(result.diagnostics));
}

await Promise.all(
  [...result.files].map(async ([path, bytes]) => {
    const file = paths.join("dist", path);

    await mkdir(paths.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }),
);

logger.info("Wrote", result.files.size, "public files");
