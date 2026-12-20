import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../packages/site-build/src/build.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const sourceRoot = join(root, 'os');
const outputRoot = join(root, 'dist');

async function filesAt(directory) {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...(await filesAt(path)));
    else result.push(path);
  }
  return result;
}

const snapshot = new Map();
for (const path of await filesAt(sourceRoot)) {
  const relativePath = relative(sourceRoot, path).replaceAll('\\', '/');
  snapshot.set(`/${relativePath}`, new Uint8Array(await readFile(path)));
}
const result = await build(snapshot, {
  profiles: 'all',
  sourceDateEpoch: 0,
  releaseId: 'fixture',
  origin: 'http://localhost:4173',
  base: '/',
  features: {},
});
if (!result.ok)
  throw new Error(result.diagnostics.map(({ code, message }) => `${code}: ${message}`).join('\n'));
await mkdir(outputRoot, { recursive: true });
for (const [path, bytes] of result.files) await writeFile(join(outputRoot, path), bytes);
for (const [path, bytes] of snapshot) {
  if (!path.startsWith('/srv/site/assets/')) continue;
  const relativeAsset = path.slice('/srv/site/assets/'.length);
  await mkdir(join(outputRoot, relativeAsset.slice(0, relativeAsset.lastIndexOf('/') + 1)), {
    recursive: true,
  });
  await writeFile(join(outputRoot, relativeAsset), bytes);
}
