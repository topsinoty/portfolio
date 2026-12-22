import { buildFile } from "~/boot/schema";
import type { SessionParts, Handler } from "~/boot/types";
import { parse, stringify } from "smol-toml";
import { decode, encode, messageOf } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { create } from "@packages/release/build/index.js";
import type { Collected } from "@packages/release/build/index.js";

const release = create({});
function one(message: any){ const [e]=release.step(message); if(!e) throw new Error('RELEASE_NO_EFFECT'); return e as any; }
function isText(bytes: Uint8Array): boolean { return Boolean(one({isText:{bytes}}).text?.value); }
function collectChanges(changes: any): Collected { return one({collectChanges:{changes:[...changes]}}).collected.value; }
function groupByRepository(changes: any){ return new Map(one({groupByRepository:{changes:[...changes]}}).groups.values); }
async function renderPatch(changes: any, readBase:(path:string)=>Promise<string|undefined>){
  const entries = await Promise.all(changes.map(async (c:any)=>[c.path, await readBase(c.path)]));
  return one({renderPatch:{changes:[...changes], base:new Map(entries)}}).patch.text;
}
function zipChanges(input:any){ return one({zipChanges:{changes:input}}).archive.bytes; }
import type { Action, ActionResult } from "~/usr/lib/commands";

const home = "/home/visitor";
const buildSettings = `${home}/.config/build.toml`;
const profiles = "/srv/site/content/profiles";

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

async function profileNames(fs: FileSystem) {
  const entries = await fs.list(profiles);

  return entries
    .filter((entry) => entry.name.endsWith(".json"))
    .map((entry) => entry.name.slice(0, -".json".length));
}

async function savedProfile(fs: FileSystem) {
  const info = await fs.stat(buildSettings);

  if (!info) {
    return undefined;
  }

  const bytes = await fs.read(buildSettings);

  return buildFile.parse(parse(decode(bytes))).profile;
}

async function collected(parts: SessionParts) {
  const { changes } = await parts.changes();

  return collectChanges(changes.filter((item) => !item.path.startsWith(`${home}/.local/state/`)));
}

async function patchOf(parts: SessionParts, set: Collected) {
  return renderPatch(set.changes, async (path) => {
    const bytes = await parts.readBase(path);

    return bytes && isText(bytes) ? decode(bytes) : undefined;
  });
}

function skippedLines(set: Collected) {
  return set.skipped.map((item) => `Left out ${item.path}: ${item.reason}`);
}

async function showDiff(parts: SessionParts) {
  const set = await collected(parts);
  const short = parts.release.slice(0, 12);

  if (set.changes.length === 0 && set.skipped.length === 0) {
    return done(`No changes since release ${short}`);
  }

  const groups = await Promise.all(
    groupByRepository(set.changes)
      .entries()
      .map(async ([repository, changes]) => {
        const patch = await patchOf(parts, {
          changes,
          skipped: [],
        });

        return `${repository} against ${short}\n${patch}`;
      }),
  );

  return done([...groups, ...skippedLines(set)].join("\n"));
}

async function exportChanges(parts: SessionParts, parameters: ReadonlyArray<string>) {
  const set = await collected(parts);

  if (set.changes.length === 0) {
    return failed(
      ["Nothing to export. Edit a file under /srv or /etc first.", ...skippedLines(set)].join("\n"),
    );
  }

  const short = parts.release.slice(0, 12);

  if (parameters.includes("--patch")) {
    parts.desktop.download(`changes-${short}.patch`, await patchOf(parts, set), "text/x-diff");
  } else {
    const archive = zipChanges({
      baseRelease: parts.release,
      baseCommit: parts.commit,
      files: [...set.changes],
    });

    parts.desktop.download(`changes-${short}.zip`, new Uint8Array(archive), "application/zip");
  }

  const noun = set.changes.length === 1 ? "file" : "files";

  return done([`Exported ${String(set.changes.length)} ${noun}`, ...skippedLines(set)].join("\n"));
}

async function resetWorkspace(parts: SessionParts) {
  type ResetChoice = "export" | "discard" | "cancel";
  const initial = await parts.changes();
  const all = initial.changes.filter((item) => !item.path.startsWith(`${home}/.local/state/`));

  if (all.length === 0) {
    return done("Nothing to reset");
  }

  const choice = await parts.desktop.choose<ResetChoice>(
    `Reset discards ${String(all.length)} saved changes, including files in your home folder.`,
    all.map((change) => `${change.type} ${change.path}`),
    [
      {
        value: "export",
        label: "Export a ZIP first",
      },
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

  if (choice === "export") {
    return exportChanges(parts, ["--zip"]);
  }

  try {
    await parts.reset(all, `${home}/.local/state/`);
  } catch (error) {
    if (error instanceof Error && error.message === "WORKSPACE_CHANGED") {
      return failed("Changes arrived while the dialog was open. Review reset again.");
    }

    throw error;
  }

  return done(`Reset to release ${parts.release.slice(0, 12)}`);
}

const handlers = new Map<string, Handler>([
  ["diff", showDiff],
  ["export", exportChanges],
  ["reset", resetWorkspace],
  [
    "open",
    async (parts, [path = ""]) => {
      await parts.desktop.openEditor(path);

      return done();
    },
  ],
  [
    "pick",
    async (parts, parameters) => {
      const picked = parameters.includes("--apps")
        ? await parts.desktop.pickApps()
        : await parts.desktop.pickFiles(parameters[1] ?? home, false);

      return picked.length > 0
        ? done(picked.join("\n"))
        : failed("Cancelled. Type pick to try again.");
    },
  ],
  [
    "wm",
    async (parts) => {
      const problem = await parts.desktop.reload();

      return problem === undefined ? done("Window settings applied") : failed(problem);
    },
  ],
  [
    "profile",
    async (parts, [name]) => {
      const names = await profileNames(parts.fs);

      if (name === undefined) {
        const current = (await savedProfile(parts.fs)) ?? "all";

        return done(`Building ${current}. Profiles: ${names.join(", ")}`);
      }

      if (!names.includes(name)) {
        return failed(`Unknown profile ${name}. Type profile to list them.`);
      }

      await parts.fs.write(buildSettings, encode(stringify({ profile: name })));

      return done(`Build will use the ${name} profile`);
    },
  ],
  [
    "apps",
    (parts) => {
      const list = parts.apps().map((app) => `${app.name}\t${app.description}`);

      return Promise.resolve(done(list.join("\n") || "No apps are installed"));
    },
  ],
]);

export function browserHost(parts: SessionParts) {
  return {
    async execute(action: Action) {
      const handler = handlers.get(action.name);

      if (!handler) {
        return parts.apps().some((app) => app.name === action.name)
          ? parts.launch(action.name)
          : failed(`${action.name} is not part of this release yet. Type help to see what works.`);
      }

      try {
        return await handler(parts, action.args);
      } catch (error) {
        return failed(`${action.name}: ${messageOf(error)}`);
      }
    },
  };
}
