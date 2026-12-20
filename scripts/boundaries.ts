import { readFile, readdir } from "node:fs/promises";
import pathTools from "node:path";
import ts from "typescript";

const { join, relative, resolve, sep } = pathTools;

function packageName(path: string): string | undefined {
  const [root, name] = relative(".", path).split(sep);

  return root === "packages" ? name : undefined;
}

function checkReference(file: string, reference: string): void {
  const owner = packageName(file);
  const source = owner && file.startsWith(join("packages", owner, "src") + sep);

  if (source && reference.startsWith("node:")) {
    throw new Error(`${file}: move Node I/O into a host adapter`);
  }

  if (!reference.startsWith(".")) {
    return;
  }

  const path = resolve(file, "..", reference);
  const target = packageName(path);

  if (source && !target) {
    throw new Error(`${file}: packages cannot import host code`);
  }

  if (!target) {
    return;
  }

  if (source && path.startsWith(resolve("packages", target, "node") + sep)) {
    throw new Error(`${file}: use an injected host interface`);
  }

  checkBarrel(file, path, target, reference);
}

function checkBarrel(file: string, path: string, target: string, reference: string) {
  const isLocal =
    target === packageName(file) && file.startsWith(join("packages", target, "src") + sep);

  const isBarrel = ["src", "node"].some(
    (root) => path === resolve("packages", target, root, "index.ts"),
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

async function inspectFile(path: string) {
  if (
    [".mts", ".mjs", ".cts", ".cjs", ".js", ".tsx"].some((extension) => path.endsWith(extension))
  ) {
    throw new Error(`${path}: use .ts`);
  }

  if (!path.endsWith(".ts")) {
    return;
  }

  const source = await readFile(path, "utf8");

  inspect(path, ts.createSourceFile(path, source, ts.ScriptTarget.Latest));
}

async function inspectDirectory(directory: string) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });

  const files = entries.filter((entry) => entry.isFile());

  await Promise.all(files.map((entry) => inspectFile(join(entry.parentPath, entry.name))));
}

export async function checkSources(): Promise<void> {
  const roots = new Set(["packages", "os", "scripts", "worker", "test"]);
  const directories = await readdir(".");
  const present = directories.filter((directory) => roots.has(directory));

  await Promise.all(present.map((directory) => inspectDirectory(directory)));
}
