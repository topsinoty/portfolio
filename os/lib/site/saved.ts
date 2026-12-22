import type { FileSystem } from "~/lib/runtime/filesystem";
import { invoke, type ProgramContext } from "~/lib/program";
import type { BuildOptions, Diagnostic } from "@packages/site-build";
import { build } from "~/lib/site/build/run";
import { isSiteInput, checkOutcome } from "~/lib/site/inputs";
import { optionsSchema } from "~/lib/site/contract";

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
