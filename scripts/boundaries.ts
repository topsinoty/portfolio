import { readFile, readdir } from 'node:fs/promises';
import pathTools from 'node:path';
import ts from 'typescript';

const { join, relative, resolve, sep } = pathTools;
function packageName(path: string): string | undefined {
  const [root, name] = relative('.', path).split(sep);
  return root === 'packages' ? name : undefined;
}

function checkReference(file: string, reference: string): void {
  if (!reference.startsWith('.')) {
    return;
  }
  const path = resolve(file, '..', reference);
  const target = packageName(path);
  if (!target) {
    return;
  }
  const isLocal =
    target === packageName(file) && file.startsWith(join('packages', target, 'src') + sep);
  const isBarrel = ['src', 'node'].some(
    (root) => path === resolve('packages', target, root, 'index.ts'),
  );
  if (!isLocal && !isBarrel) {
    throw new Error(`${file}: import ${target} through its public index.ts (${reference})`);
  }
}

function inspect(file: string, source: ts.Node): void {
  if (
    (ts.isImportDeclaration(source) || ts.isExportDeclaration(source)) &&
    source.moduleSpecifier &&
    ts.isStringLiteral(source.moduleSpecifier)
  ) {
    checkReference(file, source.moduleSpecifier.text);
  }
  if (ts.isCallExpression(source) && source.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const first = source.arguments[0];
    if (first && ts.isStringLiteral(first)) {
      checkReference(file, first.text);
    }
  }
  ts.forEachChild(source, (child) => {
    inspect(file, child);
  });
}

export async function checkSources(): Promise<void> {
  const roots = new Set(['packages', 'os', 'scripts', 'worker', 'test']);
  const directories = await readdir('.');
  for (const directory of directories) {
    if (!roots.has(directory)) {
      continue;
    }
    const entries = await readdir(directory, { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      const path = join(entry.parentPath, entry.name);
      if (['.mts', '.mjs', '.cts', '.cjs'].some((extension) => path.endsWith(extension))) {
        throw new Error(`${path}: use .ts`);
      }
      if (path.endsWith('.ts')) {
        inspect(
          path,
          ts.createSourceFile(path, await readFile(path, 'utf8'), ts.ScriptTarget.Latest),
        );
      }
    }
  }
}
