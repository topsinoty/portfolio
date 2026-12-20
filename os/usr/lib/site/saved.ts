import { preferences } from "./schema.ts";
import { parse } from "smol-toml";
import { decode } from "../../../../packages/core/src/index.ts";
import type { FileSystem } from "../../../../packages/fs/src/index.ts";
import { invoke, type ProgramContext } from "../../../../packages/kernel/src/index.ts";
import { inHome } from "../../../../packages/shell/src/index.ts";
import {
  build,
  type BuildOptions,
  type Diagnostic,
} from "../../../../packages/site-build/src/index.ts";
import { isSiteInput, checkOutcome } from "./inputs.ts";
import { optionsSchema } from "./contract.ts";

export const buildSettings = "~/.config/build.toml";

export async function savedProfile(context: Pick<ProgramContext, "fs" | "env">) {
  const path = inHome(context, buildSettings);

  if (!(await context.fs.stat(path))) {
    return undefined;
  }

  const bytes = await context.fs.read(path);

  return preferences.parse(parse(decode(bytes))).profile;
}

export async function profileNames(fs: Pick<FileSystem, "list">) {
  const entries = await fs.list("/srv/site/content/profiles");

  return entries
    .filter(({ name }) => name.endsWith(".json"))
    .map(({ name }) => name.slice(0, -".json".length));
}

export async function knownProfile(fs: Pick<FileSystem, "list">, name: string) {
  const names = await profileNames(fs);

  if (!names.includes(name)) {
    throw new Error(`Unknown profile ${name}. Type profile to list them.`);
  }

  return name;
}

export async function optionsFor(context: Pick<ProgramContext, "request">) {
  return optionsSchema.parse(await invoke(context, "release@1", "options"));
}

export async function renderSaved(fs: Pick<FileSystem, "snapshot">, options: BuildOptions) {
  const snapshot = await fs.snapshot(undefined, isSiteInput);
  const result = await build(new Map(snapshot.entries()), options);

  return {
    result,
    revision: snapshot.revision,
  };
}

export function printDiagnostics(
  context: Pick<ProgramContext, "stdout" | "stderr">,
  diagnostics: ReadonlyArray<Diagnostic>,
  path?: string,
) {
  const { code, output, error } = checkOutcome(diagnostics, path);

  context.stdout.write(`${output}\n`);

  if (error) {
    context.stderr.write(`${error}\n`);
  }

  return code;
}
