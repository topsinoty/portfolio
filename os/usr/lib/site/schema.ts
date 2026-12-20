import * as z from "zod/mini";

export const preferences = z.object({ profile: z.exactOptional(z.string()) });
