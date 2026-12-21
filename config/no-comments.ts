import type { Rule } from "eslint";

export const noComments: Rule.RuleModule = {
  create(context) {
    function inspect() {
      for (const comment of context.sourceCode.getAllComments()) {
        context.report({
          loc: comment.loc ?? context.sourceCode.getLocFromIndex(0),
          message: "Express intent in names, structure and tests.",
        });
      }
    }

    return { Program: inspect };
  },
};
