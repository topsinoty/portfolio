import type { Registration, ProgramContext } from "../../kernel/src/index.ts";
import { connectPreview, previewBase } from "../../preview/src/index.ts";
import { activeElement, type Shared } from "./shared.ts";

export interface PreviewState {
  readonly session: string;
  generation: number;
  view?: HTMLIFrameElement;
  window?: number;
  delivered?: (generation: number, files: ReadonlyMap<string, Uint8Array>) => Promise<string>;
}

export function createPreviewState(): PreviewState {
  return {
    session: crypto.randomUUID(),
    generation: 0,
  };
}

export function nextPreview(shared: Shared) {
  shared.preview.generation += 1;

  const { generation } = shared.preview;

  return {
    generation,
    base: previewBase(shared.preview.session, generation),
  };
}

function frameFor(body: HTMLElement) {
  const banner = document.createElement("p");
  const view = document.createElement("iframe");

  banner.className = "preview-banner";
  banner.textContent = "Your version. Not published. Links stay inside this preview.";
  view.className = "preview-view";
  view.title = "Preview of your build";
  view.referrerPolicy = "no-referrer";
  body.append(banner, view);

  return {
    banner,
    view,
  };
}

async function startPreview(shared: Shared, context: ProgramContext) {
  const { wm, windows, opened, options, preview } = shared;
  const origin = options.preview ?? "";
  const opener = activeElement();

  const id = wm.create({
    pid: context.pid,
    title: "Preview",
    workspace: 2,
  });

  const body = windows.content(id);

  if (!body || origin === "") {
    throw new Error("Preview is not available here. Type export --zip to keep your changes.");
  }

  const { banner, view } = frameFor(body);

  try {
    const client = await connectPreview(body, origin, preview.session);

    preview.view = view;
    preview.window = id;
    preview.delivered = client.deliver;

    opened.set(id, {
      opener,
      cleanup() {
        delete preview.view;
        delete preview.window;
        delete preview.delivered;
        void client.dispose();
      },
    });
  } catch {
    banner.textContent =
      "Preview could not start in this browser. Type export --zip to keep your changes.";

    opened.set(id, {
      opener,
      cleanup: () => undefined,
    });
  }

  options.kernel.setWindow(context.pid, String(id));
  context.ready();
}

export function previewRegistration(shared: Shared): Registration {
  return {
    name: "preview",
    package: "preview",
    version: "0.1.0",
    kind: "window",
    read: [],
    write: [],
    create: () => ({
      start: async (context) => startPreview(shared, context),
      stop: () => undefined,
    }),
  };
}

export async function showPreview(
  shared: Shared,
  generation: number,
  files: ReadonlyMap<string, Uint8Array>,
) {
  if (!shared.preview.delivered) {
    const ticket = shared.options.kernel.spawn("preview", []);

    await ticket.ready;
  }

  const { delivered, view } = shared.preview;

  if (!delivered || !view) {
    return "Preview is unavailable. Type export --zip to keep your changes.";
  }

  view.src = await delivered(generation, files);

  if (shared.preview.window !== undefined) {
    shared.wm.focus(shared.preview.window);
  }

  return undefined;
}
