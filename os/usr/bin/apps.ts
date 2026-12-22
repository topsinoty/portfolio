import * as z from "zod/mini";
import { createCommand } from "~/usr/lib/command";
import { decode } from "~/usr/lib/runtime/core";
import { missing } from "~/usr/lib/runtime/filesystem/missing";

const apps = "/usr/share/applications";

const record = z.object({
  command: z.string(),
  description: z.string(),
});

export const { spec, run } = createCommand(
  {
    name: "apps",
    usage: "apps",
    description: "List installed apps",
  },
  async ({ context, print }) => {
    const isExists = (await context.fs.stat(apps)) !== missing;
    const entries = isExists ? await context.fs.list(apps) : [];

    const lines = await Promise.all(
      entries.map(async ({ name }) => {
        const text = decode(await context.fs.read(`${apps}/${name}`));
        const app = record.parse(JSON.parse(text));

        return `${app.command}\t${app.description}`;
      }),
    );

    print(lines.join("\n") || "No apps are installed");
  },
);
