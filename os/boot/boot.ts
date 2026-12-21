import { manifestSchema, indexSchema, originsSchema } from "~/boot/schema";
import type { BootLog, BootSettings, Running } from "~/boot/types";
import { checked, sequence } from "@packages/core";
import { createDesktop } from "@packages/desktop";
import { httpBase, openWorkspace, type FileSystem } from "@packages/fs";
import { platformCall } from "~/boot/platform";
import { startMachine } from "~/boot/browser";
import { browserVolume } from "~/boot/storage";
import { createBuilder } from "~/boot/builder";
import { createBootLog } from "~/boot/log";
import { isSiteInput } from "~/usr/lib/site/inputs";
import { browserHost } from "~/boot/session";

const manifestName = "The manifest";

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

  run.undo.push(() => {
    workspace.close();
  });

  const base = httpBase(index, async (path) => fetch(`${root}/_os${path}`));
  const listed = new Set(index.map((file) => file.path));

  run.readBase = async (path) => (listed.has(path) ? base.read(path) : undefined);

  run.volume = browserVolume({
    base,
    workspace,
    manifest,
    options: {
      profiles: "all",
      origin: location.origin,
      base: "/",
      features: {
        system: true,
        pinned: true,
      },
      releaseId: manifest.releaseId,
      sourceDateEpoch: manifest.sourceDateEpoch,
    },
  });

  const status = run.volume.status();

  return {
    detail: status.readOnly ? `${status.backend}, read only` : status.backend,
  };
}

async function startSystem(root: string, run: Running, log: BootLog) {
  const { storage, status } = need(run.volume, "Storage");

  const machine = await startMachine({
    root,
    log,
    storage,
    fetchBytes,
    status: status(),
    invoke: async (service, method, parameters) => platformCall(run, service, method, parameters),
    report(text) {
      run.desktop?.announce(text);
    },
    failed(text) {
      run.desktop?.announce(text);
    },
  });

  run.machine = machine;
  run.undo.push(async () => machine.shutdown());

  const manifest = need(run.manifest, manifestName);

  run.builder = createBuilder({
    fs: machine.fs,
    workerUrl: `${root}/build-worker.js`,
    releaseId: manifest.releaseId,
    sourceDateEpoch: manifest.sourceDateEpoch,
    origin: location.origin,
  });

  return {
    detail: `${String(machine.plan.commands.length)} commands`,
  };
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
  settings.left();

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

async function readOrigins(fs: FileSystem) {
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
  const machine = need(run.machine, "The machine");
  const { fs } = machine;
  const builder = need(run.builder, "The builder");
  const link = await loadStyles();

  run.undo.push(() => {
    link.remove();
  });

  const origins = await readOrigins(fs);

  const desktop = await createDesktop({
    system: machine.system,
    windows: machine.windows,
    fs,
    ...(origins && { preview: origins.preview }),
    release: settings.release,
    page: pageParts(),
    commands: () => machine.plan.commands,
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

  machine.attach(desktop);

  const manifest = need(run.manifest, manifestName);

  run.host = browserHost({
    desktop,
    builder,
    fs,
    changes: machine.changes,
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

    await log.step("Start the kernel and servers", async () => startSystem(root, run, log));
    await log.step("Attach wm to the page", async () => attachDesktop(run, settings));
    await log.step("Ready", () => Promise.resolve({}));
    await need(run.machine, "The machine").log();
  } catch (error) {
    await exitSystem(run, settings);
    throw error;
  }
}
