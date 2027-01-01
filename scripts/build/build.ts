import { glob, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import paths from "node:path";
import { build } from "esbuild";
import { pages } from "@scripts/build/pages";

const system = "/assets/system/";
const entries = {
  "system-entry": "os/boot/display/entry.ts",
  "system/desktop": "os/boot/display/desktop.ts",
  "system/kernel": "os/boot/host/kernel.ts",
  "system/domain": "os/boot/host/domain.ts",
};

async function bundles() {
  const result = await build({
    entryPoints: entries,
    outdir: "/assets",
    bundle: true,
    format: "esm",
    target: "es2023",
    platform: "browser",
    write: false,
    minify: true,
    legalComments: "inline",
    charset: "utf8",
    logLevel: "silent",
  });

  return result.outputFiles.map((file): [string, Uint8Array] => [file.path, file.contents]);
}

async function served(folder: string, at: string) {
  const found = await Array.fromAsync(glob(`${folder}/**/*`, { withFileTypes: true }));

  return Promise.all(
    found
      .filter((entry) => entry.isFile())
      .map(async (entry): Promise<[string, Uint8Array]> => {
        const path = paths.join(entry.parentPath, entry.name);

        return [`${at}${paths.relative(folder, path)}`, await readFile(path)];
      }),
  );
}

const files = new Map([
  ...(await pages(process.env["SITE_ORIGIN"] ?? "http://127.0.0.1:4390")),
  ...(await bundles()),
  ...(await served("os/srv/modules/os", system)),
  ...(await served("os/boot/site", "/assets/host/")),
  ...(await served("build/images", `${system}images/`)),
  [`${system}transpile.js`, await readFile("tools/transpile/build/index.js")],
]);

await rm("dist", { recursive: true, force: true });

for (const [name, bytes] of files) {
  const file = paths.join("dist", name);

  await mkdir(paths.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

process.stdout.write(`Built dist with ${String(files.size)} files\n`);
