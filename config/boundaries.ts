import { readdirSync } from "node:fs";
import type { Linter } from "eslint";

const packages = readdirSync("modules", { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const entries = packages.map((name) => ({
  target: ["./os/**", "./scripts/**", "./config/**", "./test/**"],
  from: `./modules/${name}`,
  except: ["./build/index.js"],
  message: `Import ${name} through @modules/ and the interface it provides`,
}));

export const boundaries: Linter.Config = {
  files: ["**/*.ts"],
  rules: {
    "import-x/no-restricted-paths": [
      "error",
      {
        zones: [
          ...entries,
          {
            target: "./os/boot/host",
            from: "./os/boot/display",
            message: "Only the presentation adapter touches the page",
          },
        ],
      },
    ],
  },
};
