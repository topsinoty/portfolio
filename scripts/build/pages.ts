import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { glob, mkdir, readFile, writeFile } from "node:fs/promises";
import paths from "node:path";
import { promisify } from "node:util";
import { parse } from "smol-toml";
import * as z from "zod/mini";
import { transpiler } from "~/boot/platform/transpile";

const pin = z.object({ url: z.string(), sha256: z.string() });
interface Instance {
  step(message: unknown): Promise<unknown>;
}
const factory = z.custom<{ create(): Promise<Instance> }>(
  (value) => typeof value === "function" && "create" in value,
);
const component = z.object({ site: z.object({ Instance: factory }) });
const glue = z.object({
  start: z.custom<(imports: unknown, pause: () => undefined) => Promise<unknown>>(
    (value) => typeof value === "function",
  ),
});
const diagnostic = z.object({
  code: z.string(),
  severity: z.string(),
  path: z.string(),
  message: z.string(),
  line: z.number(),
  column: z.number(),
});
const file = z.tuple([z.string(), z.instanceof(Uint8Array)]);
const output = z.object({
  files: z.array(file),
  diagnostics: z.array(diagnostic),
  ok: z.boolean(),
});
const built = z.tuple([z.object({ val: output })]);
const execute = promisify(execFile);
const pinned = "scripts/build/site.toml";
const TRANSPILER = "tools/transpile/build/index.js";
const project = z.object({ version: z.string() });

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function download(cached: string, url: string) {
  try {
    return new Uint8Array(await readFile(cached));
  } catch {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`${url}: ${String(response.status)}`);
    }

    return new Uint8Array(await response.arrayBuffer());
  }
}

async function builder() {
  const { url, sha256 } = pin.parse(parse(await readFile(pinned, "utf8")));
  const cached = `node_modules/.cache/site-build/${sha256}.wasm`;
  const bytes = await download(cached, url);

  if (digest(bytes) !== sha256) {
    throw new Error(`${url} does not match the sha256 in ${pinned}`);
  }

  await mkdir("node_modules/.cache/site-build", { recursive: true });
  await writeFile(cached, bytes);
  const transpile = await transpiler(await import(paths.resolve(TRANSPILER)));
  const source = await transpile(bytes);
  const module: unknown = await import(
    `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
  );
  const exported = await glue.parse(module).start({}, () => undefined);

  return component.parse(exported).site.Instance.create();
}

async function inputs() {
  const files = await Array.fromAsync(glob("os/{srv,var/lib}/site/**/*", { withFileTypes: true }));
  const read = files
    .filter((entry) => entry.isFile())
    .map(async (entry): Promise<[string, Uint8Array]> => {
      const path = paths.relative(".", paths.join(entry.parentPath, entry.name));

      return [path.slice("os".length), new Uint8Array(await readFile(path))];
    });

  return Promise.all(read);
}

export async function pages(origin: string) {
  const instance = await builder();
  const { version } = project.parse(JSON.parse(await readFile("package.json", "utf8")));
  const { stdout: committed } = await execute("git", ["show", "-s", "--format=%ct", "HEAD"]);
  const options = {
    profiles: { tag: "all" },
    sourceDateEpoch: BigInt(committed),
    releaseId: version,
    origin,
    base: "/",
    features: [["system", true]],
  };
  const answer = await instance.step({ tag: "build", val: { files: await inputs(), options } });
  const [{ val }] = built.parse(answer);
  const report = val.diagnostics.map(
    ({ path, line, column, severity, code, message }) =>
      `${path}:${String(line)}:${String(column)} ${severity} E_${code.toUpperCase()} ${message}`,
  );

  if (!val.ok) {
    throw new Error(`Site build failed:\n${report.join("\n")}`);
  }

  if (report.length > 0) {
    process.stderr.write(`${report.join("\n")}\n`);
  }

  return new Map(val.files);
}
