import type { PreviewState, Shared } from "~/boot/display/types";
import { connectPreview } from "~/usr/lib/runtime/preview/client";
import { previewBase } from "~/usr/lib/runtime/preview/protocol";
import { activeElement, windowOf } from "~/boot/display/shared";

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

export async function startPreview(shared: Shared, pid: number) {
  const { windows, opened, options, preview } = shared;
  const origin = options.preview ?? "";
  const opener = activeElement();

  await windowOf(shared, pid);

  const body = windows.content(pid);

  if (!body || origin === "") {
    throw new Error("Preview is not available here. Type export --zip to keep your changes.");
  }

  const { banner, view } = frameFor(body);

  try {
    const client = await connectPreview(body, origin, preview.session);

    preview.view = view;
    preview.pid = pid;
    preview.delivered = client.deliver;

    opened.set(pid, {
      opener,
      cleanup() {
        delete preview.view;
        delete preview.pid;
        delete preview.delivered;
        void client.dispose();
      },
    });
  } catch {
    banner.textContent =
      "Preview could not start in this browser. Type export --zip to keep your changes.";

    opened.set(pid, {
      opener,
      cleanup: () => undefined,
    });
  }
}

export async function showPreview(
  shared: Shared,
  generation: number,
  files: ReadonlyMap<string, Uint8Array>,
) {
  if (!shared.preview.delivered) {
    await shared.wm.open("preview", []);
  }

  const { delivered, view } = shared.preview;

  if (!delivered || !view) {
    return "Preview is unavailable. Type export --zip to keep your changes.";
  }

  view.src = await delivered(generation, files);

  const window = shared.wm.desk().windows.find((item) => item.pid === shared.preview.pid);

  if (window) {
    shared.wm.send({ focus: { id: window.id } });
  }

  return undefined;
}
