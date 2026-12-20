import { createEditor, type Editor } from "../../web-editor/src/index.ts";
import { createFs, type FsAdapter } from "../../fs/src/index.ts";
import { createKernel, type Kernel } from "../../kernel/src/index.ts";
import { shellRegistration } from "../../shell/src/index.ts";
import { createTty, type Tty } from "../../tty/src/index.ts";
import { createWindowManager, type WindowManager } from "../../wm/src/index.ts";

export interface Desktop {
  readonly fs: FsAdapter;
  readonly kernel: Kernel;
  readonly tty: Tty;
  readonly wm: WindowManager;
  readonly editor: Editor;
}

export function createDesktop(): Desktop {
  const fs = createFs();

  const kernel = createKernel({
    fs,
    programs: [shellRegistration({ commands: () => [] })],
  });

  const tty = createTty({
    columns: 80,
    rows: 24,
    write: () => undefined,
    read: () => undefined,
  });

  return {
    fs,
    kernel,
    tty,
    wm: createWindowManager(),
    editor: createEditor(fs),
  };
}
