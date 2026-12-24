import type { BootSettings, Running } from "~/boot/types";
import { startMachine } from "~/boot/browser";
import { createBootLog } from "~/boot/log";

const state = { isRunning: false };

async function exitSystem(run: Running, settings: BootSettings) {
  for (const undo of run.undo.toReversed()) {
    await undo();
  }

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

export async function boot(settings: BootSettings): Promise<void> {
  if (state.isRunning) {
    return;
  }

  state.isRunning = true;
  const root = `/releases/${encodeURIComponent(settings.release)}`;
  const log = createBootLog(settings.status);
  const run: Running = { undo: [] };
  const exit = async () => exitSystem(run, settings);

  try {
    const machine = await startMachine({
      root,
      log,
      run,
      settings,
      exit,
    });

    run.undo.push(machine.shutdown);

    await log.step("Ready", () =>
      Promise.resolve({ detail: `${String(machine.plan.commands.length)} commands` }),
    );

    await machine.log();
  } catch (error) {
    await exit();
    throw error;
  }
}
