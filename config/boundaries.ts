import type { Linter } from "eslint";

export const boundaries: Linter.Config = {
  files: ["**/*.ts"],
  rules: {
    "import-x/no-restricted-paths": [
      "error",
      {
        zones: [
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
