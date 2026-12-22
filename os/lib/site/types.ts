export type CheckOutcome = Readonly<{
  code: number;
  output: string;
  error?: string;
}>;
