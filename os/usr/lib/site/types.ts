import type * as z from "zod/mini";
import type { targetSchema } from "./contract.ts";

export type CheckOutcome = Readonly<{
  code: number;
  output: string;
  error?: string;
}>;

export type Target = z.infer<typeof targetSchema>;
