import { createCommand } from "~/usr/lib/command";

import { invoke } from "~/usr/lib/program";
import { create } from "@packages/release/build/index.js";
import { build } from "~/usr/lib/site/build/run";
import { optionsFor, printDiagnostics, renderSaved } from "~/usr/lib/site/saved";
import { filesSchema, manifestSchema } from "~/usr/lib/site/contract";

export const { spec, run } = createCommand(
  {
    grants: { uses: ["release@1"] },
    globals: ["clock"],
    name: "verify",
    usage: "verify [--build | --dist]",
    description: "Compare the base release against its manifest",
    flags: {
      "--build": "Rebuild the checkout",
      "--dist": "Verify staged files",
    },
    exclusive: ["--build", "--dist"],
  },
  async ({ context, flags, print }) => {
    const manifest = manifestSchema.parse(await invoke(context, "release@1", "manifest"));
    const short = manifest.releaseId.slice(0, 12);
    const isStaged = flags.has("--dist");
    const isCheckout = flags.has("--build");

    async function rebuild() {
      const options = await optionsFor(context);

      if (isCheckout) {
        const saved = await renderSaved(context.fs, options);

        return saved.result;
      }

      const source = filesSchema.parse(await invoke(context, "release@1", "original"));

      return build(source, options);
    }

    const result = isStaged
      ? {
          ok: true,
          files: filesSchema.parse(await invoke(context, "release@1", "staged")),
          diagnostics: [],
        }
      : await rebuild();

    if (!result.ok) {
      return printDiagnostics(context, result.diagnostics);
    }

    const files = isStaged
      ? manifest.files
      : manifest.files.filter(
          ({ path }) =>
            !path.startsWith("/_") && path !== "/boot.js" && path !== "/build-worker.js",
        );

    const effects = create({}).step({ verifyManifest: { files: [...result.files], manifest: { ...manifest, files } } });
    const found = effects.find((effect) => typeof effect !== "string" && "verification" in effect);
    if (!found || typeof found === "string" || !("verification" in found)) throw new Error("Missing release verification effect");
    const report = found.verification.value;

    if (report.ok) {
      const source = isStaged
        ? "Verified staged files"
        : `Rebuilt ${String(result.files.size)} pages and assets`;

      print(`${source} for release ${short}. All match its manifest.`);

      return 0;
    }

    print(`Release ${short} does not match its manifest:`);

    function show(kind: keyof Omit<typeof report, "ok">) {
      const paths = report[kind];

      for (const path of paths) {
        print(`${kind} ${path}`);
      }
    }

    show("missing");
    show("extra");
    show("changed");

    return 1;
  },
);
