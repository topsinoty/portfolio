import { createCommand } from "../../lib/command/index.ts";

import { stringify } from "smol-toml";
import { encode } from "../../../../packages/core/src/index.ts";
import { buildSettings, knownProfile, profileNames, savedProfile } from "../../lib/site/saved.ts";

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
    const [name] = parameters;

    if (name === undefined) {
      const current = (await savedProfile(fs)) ?? "all";
      const names = await profileNames(fs);

      print(`Building ${current}. Profiles: ${names.join(", ")}`);

      return;
    }

    const profile = await knownProfile(fs, name);

    await fs.write(buildSettings, encode(stringify({ profile })));
    print(`Build will use the ${profile} profile`);
  },
);
