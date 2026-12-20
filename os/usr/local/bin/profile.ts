import { createCommand } from "../../lib/command/index.ts";

import { stringify } from "smol-toml";
import { encode } from "../../../../packages/core/src/index.ts";
import { buildSettings, savedProfile } from "../../lib/site/saved.ts";

export const { spec, run } = createCommand(
  {
    grants: { write: ["/home/visitor/.config/build.toml"] },
    name: "profile",
    usage: "profile [name]",
    description: "Read or set the default build profile",
    count: [0, 1],
    sources: ["profiles"],
  },
  async ({ context, parameters, print }) => {
    const { fs } = context;
    const entries = await fs.list("/srv/site/content/profiles");

    const profiles = entries
      .filter((item) => item.name.endsWith(".json"))
      .map(({ name }) => name.slice(0, -".json".length));

    const [profile] = parameters;

    if (profile === undefined) {
      const current = (await savedProfile(fs)) ?? "all";

      print(`Building ${current}. Profiles: ${profiles.join(", ")}`);

      return;
    }

    if (!profiles.includes(profile)) {
      throw new Error(`Unknown profile ${profile}. Type profile to list them.`);
    }

    await fs.write(buildSettings, encode(stringify({ profile })));
    print(`Build will use the ${profile} profile`);
  },
);
