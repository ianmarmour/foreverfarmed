/** The part of a lint rule's context that these rules use. */
interface RuleContext {
  readonly report: (problem: { node: unknown; message: string }) => void;
}

const reportClass = (context: RuleContext) => (node: unknown) =>
  context.report({ node, message: 'Use functions and interfaces instead of a class.' });

/** Rules from AGENTS.md that oxlint has no rule of its own for. */
const projectRules = {
  meta: { name: 'project' },
  rules: {
    'no-class': {
      create: (context: RuleContext) => ({
        ClassDeclaration: reportClass(context),
        ClassExpression: reportClass(context),
      }),
    },
  },
};

export default projectRules;
