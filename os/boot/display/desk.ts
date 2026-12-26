import * as z from "zod/mini";

const run = z.object({ text: z.string(), style: z.string() });

const line = z.object({
  index: z.int(),
  before: z.array(run),
  cursor: z.optional(z.string()),
  after: z.array(run),
});

export const frame = z.object({ dropped: z.int(), total: z.int(), lines: z.array(line) });

const rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });

const placement = z.object({
  surface: z.int(),
  rect,
  state: z.enum(["normal", "maximized", "minimized"]),
  workspace: z.int(),
  z: z.int(),
});

const action = z.object({ name: z.string(), label: z.string() });

const desk = z.object({
  windows: z.array(placement),
  workspace: z.int(),
  workspaces: z.int(),
  page: z.int(),
  minWidth: z.int(),
  focused: z.optional(z.int()),
  actions: z.array(action),
});

const grabs = z.object({ modifier: z.string(), keys: z.array(z.string()) });

const surface = z.int();

export const calls = {
  open: z.object({ title: z.string() }),
  draw: z.object({ surface, frame }),
  title: z.object({ surface, title: z.string() }),
  close: z.object({ surface }),
  arrange: z.object({ desk }),
  grab: z.object({ grabs }),
};

export type Frame = z.infer<typeof frame>;
export type Line = Omit<z.infer<typeof line>, "index">;
export type Rect = z.infer<typeof rect>;
export type Desk = z.infer<typeof desk>;
export type Grabs = z.infer<typeof grabs>;
export type Shown = z.infer<typeof placement> & Readonly<{ title: string }>;

export const unmanaged: Desk = {
  windows: [],
  workspace: 1,
  workspaces: 2,
  page: 1,
  minWidth: 760,
  actions: [],
};
