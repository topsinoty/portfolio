import { createCommand, action } from "~/usr/lib/command";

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
