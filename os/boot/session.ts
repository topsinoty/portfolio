import { parse, stringify } from "smol-toml";
import * as z from "zod/mini";
import { decode, encode, messageOf, sha256 } from "../../packages/foundation/src/index.ts";
import type { FileSystem, StoredChange } from "../../packages/fs/src/index.ts";
import {
  collectChanges,
  groupByRepository,
  isText,
  renderPatch,
  zipChanges,
  type Collected,
} from "../../packages/release/src/index.ts";
import type { Desktop } from "../../packages/desktop/src/index.ts";
import type { Action, ActionResult, CommandHost } from "../usr/lib/commands/index.ts";
import { checkOutcome } from "../usr/lib/site/inputs.ts";
import type { Builder } from "./builder.ts";

const home = "/home/visitor";
const buildSettings = `${home}/.config/build.toml`;
const profiles = "/srv/site/content/profiles";

export interface SessionParts {
  readonly desktop: Desktop;
  readonly changes: () => ReadonlyArray<StoredChange>;
  readonly readBase: (path: string) => Promise<Uint8Array | undefined>;
  readonly release: string;
  readonly commit: string;
  readonly baseFiles: () => Promise<ReadonlyMap<string, Uint8Array>>;
  readonly manifest: ReadonlyArray<{ readonly path: string; readonly sha256: string }>;
  readonly builder: Builder;
  readonly fs: FileSystem;
  readonly apps: () => ReadonlyArray<{ readonly name: string; readonly description: string }>;
  readonly launch: (name: string) => Promise<ActionResult>;
}

type Handler = (parts: SessionParts, parameters: ReadonlyArray<string>) => Promise<ActionResult>;

const buildFile = z.object({ profile: z.optional(z.string()) });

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

async function chosenProfiles(parts: SessionParts, parameters: ReadonlyArray<string>) {
  const index = parameters.indexOf("--profile");

  if (parameters.includes("--all")) {
    return "all";
  }

  const named = index === -1 ? await savedProfile(parts.fs) : parameters[index + 1];

  return named === undefined ? "all" : [named];
}

function collected(parts: SessionParts) {
  return collectChanges(parts.changes());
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
  const set = collected(parts);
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
  const set = collected(parts);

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
  const all = parts.changes();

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

  const revision = parts.fs.status().revision;

  await parts.fs.commit(
    revision,
    all.map((change) => ({
      type: "restore",
      path: change.path,
    })),
  );

  return done(`Reset to release ${parts.release.slice(0, 12)}`);
}

const releaseOnly = ["/_os/", "/boot.js", "/build-worker.js", "/manifest.json"];

async function verifyRelease(parts: SessionParts) {
  const built = await parts.builder.run({
    profiles: "all",
    base: "/",
    files: await parts.baseFiles(),
  });

  if (!built.result.ok) {
    return failed(
      `The pinned release did not rebuild. ${checkOutcome(built.result.diagnostics).output}`,
    );
  }

  const expected = new Map(
    parts.manifest
      .filter((file) => releaseOnly.every((prefix) => !file.path.startsWith(prefix)))
      .map((file) => [file.path, file.sha256]),
  );

  const outputs = await Promise.all(
    built.result.files
      .entries()
      .map(async ([path, bytes]): Promise<[string, string]> => [path, await sha256(bytes)]),
  );

  const actual = new Map(outputs);

  const missing = expected
    .keys()
    .filter((path) => !actual.has(path))
    .toArray();

  const extra = actual
    .keys()
    .filter((path) => !expected.has(path))
    .toArray();

  const changed = actual
    .entries()
    .filter(([path, hash]) => expected.has(path) && expected.get(path) !== hash)
    .map(([path]) => path)
    .toArray();

  const short = parts.release.slice(0, 12);

  if (missing.length + extra.length + changed.length === 0) {
    return done(
      `Rebuilt ${String(actual.size)} pages and assets from release ${short}. All match its manifest. Your own edits were left out.`,
    );
  }

  const report = [
    ...missing.map((path) => `missing ${path}`),
    ...extra.map((path) => `extra   ${path}`),
    ...changed.map((path) => `changed ${path}`),
  ];

  return failed([`Release ${short} does not match its manifest:`, ...report].join("\n"));
}

const handlers = new Map<string, Handler>([
  ["verify", verifyRelease],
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
    "check",
    async (parts, [target = "/"]) => {
      const built = await parts.builder.run({
        profiles: "all",
        base: "/",
      });

      return checkOutcome(built.result.diagnostics, target);
    },
  ],
  [
    "build",
    async (parts, parameters) => {
      const { generation, base } = parts.desktop.nextPreview();

      const { result, revision } = await parts.builder.run({
        profiles: await chosenProfiles(parts, parameters),
        base,
      });

      if (!result.ok) {
        return checkOutcome(result.diagnostics);
      }

      const problem = await parts.desktop.showPreview(generation, result.files);
      const summary = `Built ${String(result.files.size)} files from saved revision ${String(revision)}. This build is private and not published.`;

      return done(problem === undefined ? summary : `${summary}\n${problem}`);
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

export function browserHost(parts: SessionParts): CommandHost {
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
