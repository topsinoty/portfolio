import type { SessionParts } from "~/boot/types";

const home = "/home/visitor";
const kept = `${home}/.local/state/`;

function done(output: string) {
  return {
    code: 0,
    output,
  };
}

function failed(error: string) {
  return {
    code: 1,
    error,
  };
}

async function resetWorkspace(parts: SessionParts) {
  type ResetChoice = "discard" | "cancel";
  const initial = await parts.changes();

  const all = initial.changes.filter(
    ({ path }) => !path.startsWith(kept) && !kept.startsWith(`${path}/`),
  );

  if (all.length === 0) {
    return done("Nothing to reset");
  }

  const choice = await parts.display.choose<ResetChoice>(
    `Reset discards ${String(all.length)} saved changes, including files in your home folder.`,
    all.map((change) => `${change.type} ${change.path}`),
    [
      {
        value: "discard",
        label: "Discard changes",
      },
      {
        value: "cancel",
        label: "Keep them",
      },
    ],
    "cancel",
  );

  if (choice === "cancel") {
    return failed("Reset cancelled. Nothing changed.");
  }

  try {
    await parts.reset(all, kept);
  } catch (error) {
    if (error instanceof Error && error.message === "WORKSPACE_CHANGED") {
      return failed("Changes arrived while the dialog was open. Review reset again.");
    }

    throw error;
  }

  return done(`Reset to release ${parts.release.slice(0, 12)}`);
}

export function browserHost(parts: SessionParts) {
  return {
    reset: async () => resetWorkspace(parts),
  };
}
