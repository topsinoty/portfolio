import { createCommand } from "../../lib/command/index.ts";

import { stringify } from "smol-toml";
import { encode } from "../../../../packages/core/src/index.ts";
import { inHome } from "../../../../packages/shell/src/index.ts";
import { buildSettings, knownProfile, profileNames, savedProfile } from "../../lib/site/saved.ts";

export const { spec, run } = createCommand(
  {
    grants: { write: [buildSettings] },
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
      const current = (await savedProfile(context)) ?? "all";
      const names = await profileNames(fs);

      print(`Building ${current}. Profiles: ${names.join(", ")}`);

      return;
    }

    const profile = await knownProfile(fs, name);

    await fs.write(inHome(context, buildSettings), encode(stringify({ profile })));
    print(`Build will use the ${profile} profile`);
  },
);
