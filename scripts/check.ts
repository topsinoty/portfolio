import { glob, readFile } from "node:fs/promises";
import { run } from "@scripts/core";
import { verifyContracts } from "@scripts/contracts";

export const documentation = [
  "run",
  "--no-project",
  "--with-requirements",
  "docs/requirements.txt",
  "--",
];

const limits = [
  { pattern: "{scripts,docs}/**/*.py", limit: 100 },
  { pattern: "modules/*/src/**/*.rs", limit: 300 },
];

async function sizes() {
  for (const { pattern, limit } of limits) {
    for await (const path of glob(pattern)) {
      const text = await readFile(path, "utf8");
      const lines = text.split("\n").length - 1;

      if (lines > limit) {
        throw new Error(`${path} exceeds ${String(limit)} lines`);
      }
    }
  }

  const typescript = await Array.fromAsync(
    glob("modules/**/*.ts", { exclude: (path) => path.includes("build") }),
  );

  if (typescript.length > 0) {
    throw new Error(`modules hold no TypeScript: ${typescript.join(", ")}`);
  }
}

export async function check() {
  await sizes();
  await verifyContracts();
  await run("uv", [...documentation, "python", "scripts/vocabulary.py"]);
  await run("uv", [
    ...documentation,
    "mkdocs",
    "build",
    "--strict",
    "--quiet",
    "--site-dir",
    "build/docs",
  ]);
  await run("cargo", ["fmt", "--all", "--check"]);
  await run("cargo", [
    "clippy",
    "--workspace",
    "--all-targets",
    "--locked",
    "--",
    "-D",
    "warnings",
  ]);
  await run("cargo", ["test", "--workspace", "--locked", "--quiet"]);

  for (const command of ["typecheck", "lint", "lint:unused", "lint:css", "format:check"]) {
    await run("pnpm", [command]);
  }
}
