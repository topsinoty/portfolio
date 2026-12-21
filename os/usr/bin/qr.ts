import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "qr",
    usage: "qr",
    description: "Launch the QR code generator",
  },
  action,
);
