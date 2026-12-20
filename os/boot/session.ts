import { parse, stringify } from "smol-toml";
import * as z from "zod/mini";
import { decode, encode, messageOf } from "../../packages/foundation/src/index.ts";
import type { FileSystem } from "../../packages/fs/src/index.ts";
import type { Desktop } from "../../packages/desktop/src/index.ts";
import type { Action, ActionResult, CommandHost } from "../usr/lib/commands/index.ts";
import { checkOutcome } from "../usr/lib/site/inputs.ts";
import type { Builder } from "./builder.ts";

const home = "/home/visitor";
const buildSettings = `${home}/.config/build.toml`;
const profiles = "/srv/site/content/profiles";

export interface SessionParts {
  readonly desktop: Desktop;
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

const handlers = new Map<string, Handler>([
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
      const { result, revision } = await parts.builder.run({
        profiles: await chosenProfiles(parts, parameters),
        base: "/",
      });

      return result.ok
        ? done(
            `Built ${String(result.files.size)} files from saved revision ${String(revision)}. This build is private and not published.`,
          )
        : checkOutcome(result.diagnostics);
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
