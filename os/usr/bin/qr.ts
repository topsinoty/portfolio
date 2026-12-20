import { createCommand, action } from "../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "qr",
    usage: "qr",
    description: "Launch the QR code generator",
  },
  action,
);
