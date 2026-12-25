import { readdirSync } from "node:fs";
import type { Linter } from "eslint";

const packages = readdirSync("packages", { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const entries = packages.map((name) => ({
  target: ["./os/**", "./tools/**", "./config/**", "./test/**"],
  from: `./packages/${name}`,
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
            target: "./os/boot/loader.ts",
            from: "./os/lib/runtime/apps.ts",
            message: "The loader reads module files by path; pkgm owns the install records",
          },
          {
            target: ["./os/boot/boot.ts", "./os/boot/machine.ts"],
            from: [
              "./os/boot/display",
              "./os/boot/workspace",
              "./os/boot/drivers/storage.ts",
              "./os/lib/runtime/filesystem",
            ],
            message: "The bootloader only loads and starts the kernel",
          },
        ],
      },
    ],
  },
};
