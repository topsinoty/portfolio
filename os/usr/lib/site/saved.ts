import { preferences } from "~/usr/lib/site/schema";
import { parse } from "smol-toml";
import { decode } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { invoke, type ProgramContext } from "~/usr/lib/program";
import { inHome } from "~/usr/lib/command";
import type { BuildOptions, Diagnostic } from "@packages/site-build";
import { build } from "~/usr/lib/site/build/run";
import { isSiteInput, checkOutcome } from "~/usr/lib/site/inputs";
import { optionsSchema } from "~/usr/lib/site/contract";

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
  const result = build(new Map(snapshot.entries()), options);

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
