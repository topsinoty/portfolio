import { readdir, readFile } from 'node:fs/promises';
import { parse } from 'smol-toml';
import { descriptorSchema } from '../packages/pkgm/src/index.ts';
import { messageOf } from '../packages/foundation/src/index.ts';

const errors: string[] = [];
const entries = await readdir('packages', { withFileTypes: true });
for (const entry of entries) {
  if (!entry.isDirectory()) {
    continue;
  }
  const path = `packages/${entry.name}/package.toml`;
  try {
    const source = await readFile(path, 'utf8');
    const descriptor = descriptorSchema.parse(parse(source));
    if (descriptor.id !== entry.name) {
      throw new Error('Package directory must match its ID');
    }
  } catch (error) {
    errors.push(`${path}: ${messageOf(error)}`);
  }
}
if (errors.length > 0) {
  throw new Error(errors.join('\n'));
}
console.log('Package descriptors valid');
