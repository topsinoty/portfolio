import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    grants: { write: ["/var/lib/pkg", "/usr/share/applications", "/etc/packages.lock"] },
    name: "pkgm",
    usage: "pkgm install <id> <url> [version] | update <id> | remove <id> | list",
    description: "Manage this installation",
    count: [1, 4],
    subcommands: {
      install: "Install an app from its release address",
      update: "Install the latest release of an app",
      remove: "Remove an installed app",
      list: "List installed apps",
    },
  },
  action,
);
