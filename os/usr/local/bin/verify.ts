import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "verify",
    usage: "verify [--build | --dist]",
    description: "Compare the base release against its manifest",
    flags: {
      "--build": "Rebuild the checkout",
      "--dist": "Verify staged files",
    },
    exclusive: ["--build", "--dist"],
  },
  action,
);
