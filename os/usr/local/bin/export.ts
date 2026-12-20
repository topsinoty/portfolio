import { createCommand, action } from "../../lib/command/index.ts";

export const { spec, run } = createCommand(
  {
    name: "export",
    usage: "export [--patch | --zip]",
    description: "Download your edits",
    flags: {
      "--patch": "Download a patch",
      "--zip": "Download a ZIP archive",
    },
    exclusive: ["--patch", "--zip"],
  },
  action,
);
