import * as z from "zod/mini";

export const natural = z.int().check(z.minimum(0));
