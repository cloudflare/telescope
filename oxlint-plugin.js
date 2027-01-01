// ESLint core rules that Oxlint does not have, or that report less there.
import { builtinRules } from 'eslint/use-at-your-own-risk';

const names = [
  'for-direction', // Oxlint misses steps stored in a constant.
  'getter-return', // Oxlint skips TypeScript files.
  'no-dupe-args', // Oxlint parses `.js` files without imports or exports as scripts.
  'no-octal', // Same.
  'no-redeclare', // Oxlint allows declarations that TypeScript merges.
  'no-self-assign', // Oxlint misses members in array patterns.
  'no-useless-assignment', // Oxlint misses assignments after a use.
];

export default {
  meta: { name: 'eslint-core' },
  rules: Object.fromEntries(names.map(name => [name, builtinRules.get(name)])),
};
