import { parse } from "smol-toml";
import * as z from "zod/mini";
import { decode } from "../../../../packages/core/src/index.ts";
import type { FileSystem } from "../../../../packages/fs/src/index.ts";
import { invoke, type ProgramContext } from "../../../../packages/kernel/src/index.ts";
import { home } from "../../../../packages/shell/src/index.ts";
import {
  build,
  type BuildOptions,
  type Diagnostic,
} from "../../../../packages/site-build/src/index.ts";
import { isSiteInput, checkOutcome } from "./inputs.ts";
import { optionsSchema } from "./contract.ts";

export const buildSettings = `${home}/.config/build.toml`;
const preferences = z.object({ profile: z.exactOptional(z.string()) });

export async function savedProfile(fs: Pick<FileSystem, "stat" | "read">) {
  if (!(await fs.stat(buildSettings))) {
    return undefined;
  }

  const bytes = await fs.read(buildSettings);

  return preferences.parse(parse(decode(bytes))).profile;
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
