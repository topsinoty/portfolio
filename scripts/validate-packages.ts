import { readdir, readFile } from 'node:fs/promises';
import paths from 'node:path';
import { parse } from 'smol-toml';
import { z } from 'zod';

const root = new URL('../packages/', import.meta.url);

function isIdentifier(value: string): boolean {
  let isFirst = true;
  for (const character of value) {
    if (isFirst && (character < 'a' || character > 'z')) {
      return false;
    }
    if (
      !isFirst &&
      character !== '-' &&
      (character < 'a' || character > 'z') &&
      (character < '0' || character > '9')
    ) {
      return false;
    }
    isFirst = false;
  }
  return value.length > 0;
}

function isVersion(value: string): boolean {
  const parts = value.split('.');
  return (
    parts.length === 3 &&
    parts.every((part) => {
      if (part.length === 0) {
        return false;
      }
      for (const character of part) {
        if (character < '0' || character > '9') {
          return false;
        }
      }
      return true;
    })
  );
}

const descriptorSchema = z.object({
  id: z.string().min(1).refine(isIdentifier),
  version: z.string().refine(isVersion),
  license: z.string().min(1),
  format: z.string().min(1),
  entry: z.string().min(1),
  provides: z.string().array().min(1),
  requires: z.string().array(),
  uses: z.string().array(),
  commands: z.string().array(),
  memory: z.string().min(1),
});

function validate(path: string, value: unknown): string[] {
  const result = descriptorSchema.safeParse(value);
  return result.success
    ? []
    : result.error.issues.map(
        (issue) => `${path}: ${issue.path.join('.') || 'descriptor'} ${issue.message}`,
      );
}

const errors: string[] = [];
const entries = await readdir(root, { withFileTypes: true });
for (const entry of entries) {
  if (!entry.isDirectory()) {
    continue;
  }
  const path = paths.join(root.pathname, entry.name, 'package.toml');
  try {
    const descriptor = parse(await readFile(path, 'utf8'));
    errors.push(...validate(path, descriptor));
  } catch (error) {
    errors.push(`${path}: ${error instanceof Error ? error.message : 'unable to read descriptor'}`);
  }
}
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Package descriptors valid');
}
