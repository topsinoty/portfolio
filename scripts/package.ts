import { logger, git } from "../packages/core/node/index.ts";
import { mkdir, writeFile } from "node:fs/promises";
import { stringify } from "smol-toml";
import { packageKey } from "../packages/pkgm/src/index.ts";
import { compilePackage, descriptors, publishedEntry } from "../packages/pkgm/node/index.ts";

const tag = process.argv[2];
const packages = await descriptors();
const item = packages.find((value) => `package-${packageKey(value)}` === tag);

if (!item) {
  throw new Error("Expected package-<id>@<exact version>");
}

const bytes = await compilePackage(item, packages);
const entry = await publishedEntry(item, bytes, await git("rev-parse", "HEAD"));
const directory = "build/package/";

await mkdir(directory, { recursive: true });
await writeFile(`${directory}package.bin`, bytes);
await writeFile(`${directory}release.toml`, stringify(entry));

await writeFile(
  `${directory}package.toml`,
  stringify({
    ...item,
    entry: "package.bin",
  }),
);

logger.info(item.id, item.version, entry.sha256);
