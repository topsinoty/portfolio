import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    name: "pick",
    usage: "pick [--files [folder] | --apps]",
    description: "Choose a file or an app",
    count: [0, 1],
    sources: ["dirs"],
    flags: {
      "--files": "Choose a file",
      "--apps": "Choose an app",
    },
    exclusive: ["--files", "--apps"],
  },
  action,
);
