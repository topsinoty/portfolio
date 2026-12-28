import { existsSync } from "node:fs";
import { glob, readFile } from "node:fs/promises";
import { run } from "@scripts/core";
import { derivedPlan } from "@scripts/plan";
import { buildWasm, workspaceMembers } from "@scripts/wasm";

export const documentation = [
  "run",
  "--no-project",
  "--with-requirements",
  "docs/requirements.txt",
  "--",
];

const linters = [
  ["tsc", "--noEmit"],
  ["eslint", "--config", "config/eslint.ts", "--max-warnings", "0", "."],
  ["knip", "--config", "config/knip.json", "--no-progress"],
  [
    "stylelint",
    "--config",
    "config/stylelint.json",
    "os/**/*.css",
    "modules/**/*.css",
    "--allow-empty-input",
    "--max-warnings",
    "0",
  ],
  [
    "prettier",
    "--config",
    "config/prettier.json",
    "--ignore-path",
    ".gitignore",
    "--ignore-path",
    "config/prettierignore",
    "--check",
    ".",
  ],
];

const limits = [
  { pattern: "{scripts,docs}/**/*.py", limit: 100 },
  { pattern: "tools/*/src/**/*.rs", limit: 300 },
  { pattern: "{modules,tools}/**/*.go", limit: 300 },
];

async function sizes() {
  for (const { pattern, limit } of limits) {
    const files = glob(pattern, { exclude: (found) => found.split("/").includes("build") });

    for await (const path of files) {
      const text = await readFile(path, "utf8");
      const lines = text.split("\n").length - 1;

      if (lines > limit) {
        throw new Error(`${path} exceeds ${String(limit)} lines`);
      }

      const notes = text.split("\n").filter((line) => line.trimStart().startsWith("//"));

      if (path.endsWith(".go") && notes.some((line) => !line.startsWith("//go:"))) {
        throw new Error(`${path} holds a comment`);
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

async function check() {
  await sizes();
  await run("python3", ["scripts/spec.py"]);
  await run("python3", ["scripts/contracts.py"]);
  await run("python3", ["-I", "scripts/release.py"]);
  await run("python3", ["scripts/worlds.py"]);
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
  const folders = await workspaceMembers();

  await buildWasm(folders);
  await derivedPlan();
  await run("cargo", ["test", "--workspace", "--locked", "--quiet"]);
  await run("go", ["test", "topsinoty.com/..."]);
  await run("go", ["vet", "-tags", "tinygo.wasm", "topsinoty.com/..."]);
  const go = folders
    .filter((folder) => existsSync(`${folder}/go.mod`) && !folder.startsWith("os/share/"))
    .map((folder) => `./${folder}/...`);

  for (const step of ["fmt", "run"]) {
    await run("golangci-lint", [step, "--config", "config/golangci.yaml", ...go]);
  }
  await run("node", [
    "--import",
    "./config/modules.ts",
    "--test",
    "--test-timeout=60000",
    "test/platform/*.ts",
    "test/services/*.ts",
  ]);

  for (const command of linters) {
    await run("pnpm", ["exec", ...command]);
  }

  await run("pnpm", ["build"]);
  await run("python3", ["scripts/links.py"]);
}

if (import.meta.main) {
  await check();
}
