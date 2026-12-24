import type { BootSettings, Running } from "~/boot/types";
import { startMachine } from "~/boot/browser";

const state = { isRunning: false };

async function exitSystem(run: Running, settings: BootSettings) {
  for (const undo of run.undo.toReversed()) {
    await undo();
  }

  run.undo.length = 0;
  state.isRunning = false;
  settings.left();
}

export async function boot(settings: BootSettings): Promise<void> {
  if (state.isRunning) {
    return;
  }

  state.isRunning = true;
  const root = `/releases/${encodeURIComponent(settings.release)}`;
  const run: Running = { undo: [] };
  const exit = async () => exitSystem(run, settings);

  try {
    const machine = await startMachine({
      root,
      run,
      settings,
      exit,
    });

    run.undo.push(machine.shutdown);

    await machine.log.step("Ready", () =>
      Promise.resolve({ detail: `${String(machine.plan.commands.length)} commands` }),
    );

    machine.log.finish();
  } catch (error) {
    await exit();
    throw error;
  }
}
