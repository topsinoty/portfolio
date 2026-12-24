import * as z from "zod/mini";
import type { StoredChange } from "~/lib/runtime/filesystem";

const answer = z.enum(["discard", "cancel"]);

export type ResetParts = Readonly<{
  release: string;
  changes: () => ReadonlyArray<StoredChange>;
  reset: (expected: ReadonlyArray<StoredChange>) => Promise<number>;
  choose: (...parameters: Array<unknown>) => Promise<unknown>;
}>;

export async function resetWorkspace(parts: ResetParts) {
  const all = parts.changes();

  if (all.length === 0) {
    return { code: 0, output: "Nothing to reset" };
  }

  const picked = await parts.choose(
    `Reset discards ${String(all.length)} saved changes, including files in your home folder.`,
    all.map((change) => `${change.type} ${change.path}`),
    [
      { value: "discard", label: "Discard changes" },
      { value: "cancel", label: "Keep them" },
    ],
    "cancel",
  );

  if (answer.parse(picked) === "cancel") {
    return { code: 1, error: "Reset cancelled. Nothing changed." };
  }

  try {
    await parts.reset(all);
  } catch (error) {
    if (error instanceof Error && error.message === "WORKSPACE_CHANGED") {
      return { code: 1, error: "Changes arrived while the dialog was open. Review reset again." };
    }

    throw error;
  }

  return { code: 0, output: `Reset to release ${parts.release.slice(0, 12)}` };
}
