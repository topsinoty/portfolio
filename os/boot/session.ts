import type { SessionParts, Handler } from "~/boot/types";
import { messageOf } from "~/usr/lib/runtime/core";
import type { Action, ActionResult } from "~/usr/lib/commands";

const home = "/home/visitor";
const kept = `${home}/.local/state/`;

function done(output?: string): ActionResult {
  return output === undefined
    ? { code: 0 }
    : {
        code: 0,
        output,
      };
}

function failed(error: string): ActionResult {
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

const handlers = new Map<string, Handler>([
  ["reset", resetWorkspace],
  [
    "open",
    async (parts, [command = "", ...parameters]) => {
      await parts.display.open(command, parameters);

      return done();
    },
  ],
]);

export function browserHost(parts: SessionParts) {
  return {
    async execute(action: Action) {
      const handler = handlers.get(action.name);

      if (!handler) {
        return failed(
          `${action.name} is not part of this release yet. Type help to see what works.`,
        );
      }

      try {
        return await handler(parts, action.args);
      } catch (error) {
        return failed(`${action.name}: ${messageOf(error)}`);
      }
    },
  };
}
