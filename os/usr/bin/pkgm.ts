import { createCommand, action } from "~/usr/lib/command";

export const { spec, run } = createCommand(
  {
    grants: { write: ["/var/lib/pkg", "/usr/share/applications", "/etc/packages.lock"] },
    name: "pkgm",
    usage: "pkgm install|update|remove|replace|list [package]",
    description: "Manage this installation",
    count: [1, 3],
    subcommands: {
      install: "Review a new app",
      update: "Review an app update",
      remove: "Remove a local app",
      replace: "Stage a replacement",
      list: "Inspect packages",
    },
    sources: ["", "files"],
  },
  action,
);
