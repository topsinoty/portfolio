import { readdirSync } from "node:fs";
import type { Linter } from "eslint";

const packages = readdirSync("packages", { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const barrels = packages.map((name) => ({
  target: ["./os/**", "./scripts/**", "./test/**", `./packages/!(${name})/**`],
  from: `./packages/${name}`,
  except: ["./src/index.ts", "./node/index.ts"],
  message: `Import ${name} through its index.ts`,
}));

export const boundaries: Linter.Config = {
  files: ["**/*.ts"],
  rules: {
    "import-x/no-restricted-paths": [
      "error",
      {
        zones: [
          ...barrels,
          {
            target: "./packages/*/src/**",
            from: ["./os", "./scripts", "./test"],
            message: "Packages cannot import host code",
          },
          {
            target: "./packages/*/src/**",
            from: "./packages/*/node/**",
            message: "Use an injected host interface",
          },
        ],
      },
    ],
  },
};

export const domain: Linter.Config = {
  files: ["packages/*/src/**/*.ts"],
  rules: { "import-x/no-nodejs-modules": "error" },
};
