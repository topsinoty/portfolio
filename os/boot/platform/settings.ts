import * as z from "zod/mini";

export const contract = z.object({ service: z.string(), version: z.string(), pin: z.string() });

const choice = z.object({ role: contract, module: z.string() });

export const plan = z.object({
  profile: z.string(),
  policy: z.string(),
  roles: z.array(contract),
  choices: z.array(choice),
});

const rule = z.strictObject({ role: z.string(), target: z.string(), action: z.string() });
const facility = z.strictObject({ service: z.string(), role: z.string() });

export const policy = z.strictObject({
  id: z.string(),
  approve: z.array(rule),
  facilities: z.array(facility),
});

interface Release {
  contract: z.infer<typeof contract>;
  interface: string;
  bundle: Uint8Array;
}

export interface Settings {
  profile: Uint8Array;
  policy: z.infer<typeof policy>;
  releases: ReadonlyArray<Release>;
}
