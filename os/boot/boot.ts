import * as patterns from "minimatch";
import * as z from "zod/mini";
import { checked, sequence } from "../../packages/core/src/index.ts";
import { createDesktop, type Desktop } from "../../packages/desktop/src/index.ts";
import {
  createOverlay,
  httpBase,
  openWorkspace,
  type FsAdapter,
  type Workspace,
} from "../../packages/fs/src/index.ts";
import { createKernel, type Kernel } from "../../packages/kernel/src/index.ts";
import { shellRegistration } from "../../packages/shell/src/index.ts";
import {
  registerCommands,
  type CommandHost,
  type CommandRegistry,
} from "../usr/lib/commands/index.ts";
import { createBuilder, type Builder } from "./builder.ts";
import { createBootLog, type BootLog } from "./log.ts";
import { isSiteInput } from "../usr/lib/site/inputs.ts";
import { browserHost } from "./session.ts";

export interface BootSettings {
  readonly release: string;
  readonly status: HTMLElement;
  readonly button: HTMLButtonElement;
}

const hash = z.string().check(z.length(64));
const manifestName = "The manifest";
const natural = z.int().check(z.minimum(0));
const kinds = z.enum(["tracked", "generated", "installed"]);
const blob = z.optional(z.string());

const fingerprint = z.object({
  path: z.string(),
  size: natural,
  sha256: hash,
});

const manifestSchema = z.object({
  releaseId: hash,
  commit: z.string().check(z.length(40)),
  sourceDateEpoch: z.int(),
  files: z.array(fingerprint),
});

const indexSchema = z.array(
  z.object({
    path: z.string(),
    size: natural,
    sha256: hash,
    kind: kinds,
    blob,
  }),
);

type Manifest = z.infer<typeof manifestSchema>;
type Index = z.infer<typeof indexSchema>;

interface Running {
  readonly undo: Array<() => Promise<void> | void>;
  manifest?: Manifest;
  index?: Index;
  workspace?: Workspace;
  fs?: FsAdapter;
  kernel?: Kernel;
  registry?: CommandRegistry;
  builder?: Builder;
  desktop?: Desktop;
  host?: CommandHost;
  readBase?: (path: string) => Promise<Uint8Array | undefined>;
}

const state = { isRunning: false };

async function fetchBytes(url: string) {
  const response = await fetch(url, { cache: "no-cache" });

  if (!response.ok) {
    throw new Error(`${url} returned ${String(response.status)}`);
  }

  return new Uint8Array(await response.arrayBuffer());
}

function need<T>(value: T | undefined, name: string): T {
  if (value === undefined) {
    throw new Error(`${name} is not ready`);
  }

  return value;
}

async function checkManifest(root: string, release: string, run: Running) {
  const manifestBytes = await fetchBytes(`${root}/manifest.json`);
  const manifest = manifestSchema.parse(JSON.parse(new TextDecoder().decode(manifestBytes)));
  const entry = manifest.files.find((file) => file.path === "/_os/index.json");

  if (!entry || manifest.releaseId !== release) {
    throw new Error("The release manifest does not match this page");
  }

  const indexBytes = await checked(await fetchBytes(`${root}/_os/index.json`), entry);

  run.manifest = manifest;
  run.index = indexSchema.parse(JSON.parse(new TextDecoder().decode(indexBytes)));

  return {
    bytes: manifestBytes.byteLength + indexBytes.byteLength,
    detail: `${String(run.index.length)} files listed`,
  };
}

async function mountStorage(root: string, release: string, run: Running) {
  const manifest = need(run.manifest, manifestName);
  const index = need(run.index, "The file index");

  const workspace = await openWorkspace({
    baseRelease: release,
    baseCommit: manifest.commit,
  });

  run.workspace = workspace;

  run.undo.push(() => {
    workspace.close();
  });

  const base = httpBase(index, async (path) => fetch(`${root}/_os${path}`));
  const listed = new Set(index.map((file) => file.path));

  run.readBase = async (path) => (listed.has(path) ? base.read(path) : undefined);

  run.fs = createOverlay(base, workspace.options);

  const status = run.fs.status();

  return {
    detail: status.readOnly ? `${status.backend}, read only` : status.backend,
  };
}

function startKernel(run: Running, log: BootLog) {
  const kernel = createKernel({
    fs: need(run.fs, "Storage"),
    bootLog: log.lines(),
  });

  run.kernel = kernel;
  run.undo.push(async () => kernel.shutdown());

  return Promise.resolve({});
}

function registerPrograms(root: string, run: Running) {
  const kernel = need(run.kernel, "The kernel");
  const manifest = need(run.manifest, manifestName);

  const registry = registerCommands(kernel, {
    execute: async (action, client) => need(run.host, "The desktop").execute(action, client),
  });

  run.registry = registry;

  run.undo.push(() => {
    registry.dispose();
  });

  kernel.register(
    shellRegistration({
      patterns,
      interactive: true,
      commands: registry.commands,
    }),
  );

  run.builder = createBuilder({
    fs: need(run.fs, "Storage"),
    workerUrl: `${root}/build-worker.js`,
    releaseId: manifest.releaseId,
    sourceDateEpoch: manifest.sourceDateEpoch,
    origin: location.origin,
  });

  return Promise.resolve({
    detail: `${String(registry.commands().length)} commands`,
  });
}

async function loadStyles() {
  const page = document.querySelector<HTMLLinkElement>('link[href*="wm/page.css"]');
  const link = document.createElement("link");
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();

  link.rel = "stylesheet";
  link.href = new URL("desktop.css", page?.href ?? location.href).href;

  link.addEventListener("load", () => {
    resolve(undefined);
  });

  link.addEventListener("error", () => {
    reject(new Error("The desktop styles could not load"));
  });

  document.head.append(link);
  await promise;

  return link;
}

function pageParts() {
  const main = document.querySelector("#workspace");
  const bar = document.querySelector("#bar");
  const tasks = document.querySelector("#tasks");

  if (!(
    main instanceof HTMLElement &&
    bar instanceof HTMLElement &&
    tasks instanceof HTMLElement
  )) {
    throw new TypeError("This page has no workspace to attach to");
  }

  return {
    main,
    bar,
    tasks,
  };
}

async function exitSystem(run: Running, settings: BootSettings) {
  await sequence(run.undo.toReversed(), async (undo) => {
    await undo();
  });

  run.undo.length = 0;
  state.isRunning = false;

  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen();
    } catch {
      settings.button.focus();
    }
  }

  settings.button.focus();
}

const originsPath = "/etc/origins.json";

const originsSchema = z.object({
  site: z.url(),
  preview: z.url(),
  runner: z.url(),
  auth: z.url(),
});

async function readOrigins(fs: FsAdapter) {
  const info = await fs.stat(originsPath);

  if (!info) {
    return undefined;
  }

  const text = new TextDecoder().decode(await fs.read(originsPath));
  const parsed = originsSchema.safeParse(JSON.parse(text));

  return parsed.success ? parsed.data : undefined;
}

async function baseFiles(run: Running) {
  const index = need(run.index, "The file index");
  const read = need(run.readBase, "The base files");

  const wanted = index.filter((file) => isSiteInput(file.path));

  const entries = await Promise.all(
    wanted.map(async (file): Promise<[string, Uint8Array]> => [
      file.path,
      (await read(file.path)) ?? new Uint8Array(),
    ]),
  );

  return new Map(entries);
}

async function attachDesktop(run: Running, settings: BootSettings) {
  const kernel = need(run.kernel, "The kernel");
  const fs = need(run.fs, "Storage");
  const builder = need(run.builder, "The builder");
  const registry = need(run.registry, "The command registry");
  const link = await loadStyles();

  run.undo.push(() => {
    link.remove();
  });

  const origins = await readOrigins(fs);

  const desktop = await createDesktop({
    kernel,
    fs,
    ...(origins && { preview: origins.preview }),
    release: settings.release,
    page: pageParts(),
    commands: registry.commands,
    async check(path) {
      const built = await builder.run({
        profiles: "all",
        base: "/",
      });

      return built.result.diagnostics.filter((item) => item.path === path);
    },
    exit: async () => exitSystem(run, settings),
  });

  run.desktop = desktop;

  run.undo.push(() => {
    desktop.dispose();
  });

  kernel.register(desktop.editorRegistration());
  kernel.register(desktop.previewRegistration());

  const manifest = need(run.manifest, manifestName);

  run.host = browserHost({
    desktop,
    builder,
    fs,
    changes: () => fs.changes(),
    readBase: need(run.readBase, "The base files"),
    baseFiles: async () => baseFiles(run),
    manifest: manifest.files,
    release: manifest.releaseId,
    commit: manifest.commit,
    apps: () => [],
    launch: (name) =>
      Promise.resolve({
        code: 1,
        error: `${name} cannot start yet`,
      }),
  });

  return {};
}

export async function boot(settings: BootSettings): Promise<void> {
  if (state.isRunning) {
    return;
  }

  state.isRunning = true;
  const root = `/releases/${encodeURIComponent(settings.release)}`;
  const log = createBootLog(settings.status);
  const run: Running = { undo: [] };

  try {
    await log.step("Check the pinned manifest", async () =>
      checkManifest(root, settings.release, run),
    );

    await log.step("Choose storage and mount the tree", async () =>
      mountStorage(root, settings.release, run),
    );

    await log.step("Start the kernel", async () => startKernel(run, log));
    await log.step("Register the installed programs", async () => registerPrograms(root, run));
    await log.step("Attach wm to the page", async () => attachDesktop(run, settings));
    await log.step("Ready", () => Promise.resolve({}));
  } catch (error) {
    await exitSystem(run, settings);
    throw error;
  }
}
