import * as z from "zod/mini";
import { implemented } from "~/lib/runtime/distro";
import type { Display } from "~/boot/display/types";

const opening = z.object({
  program: z.string(),
  args: z.array(z.string()),
});

type Screen = Readonly<{
  display: () => Display;
  reload: () => Promise<unknown>;
}>;

const windowCalls = {
  async "window@1.open"(screen: Screen, parameters: unknown) {
    const { program, args } = opening.parse(parameters);

    return screen.display().open(program, args);
  },
  async "window@1.reload"(screen: Screen) {
    return screen.reload();
  },
};

export const displayServices = implemented(windowCalls, "display");

export function displayDriver(screen: Screen) {
  return {
    "window@1.open": async (parameters: unknown) =>
      windowCalls["window@1.open"](screen, parameters),
    "window@1.reload": async () => windowCalls["window@1.reload"](screen),
    choose: async (...parameters: Parameters<Display["choose"]>) =>
      screen.display().choose(...parameters),
  };
}
