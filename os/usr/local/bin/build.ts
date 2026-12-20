import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "build",
    usage: "build [--all | --profile name]",
    description: "Build the site",
    flags: {
      "--all": "Build all profiles",
      "--profile": "Choose a profile",
    },
    values: ["--profile"],
    exclusive: ["--all", "--profile"],
    sources: ["", "profiles"],
  },
  action,
);
