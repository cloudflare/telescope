import cloudflare from '@cloudflare/oxlint-config/vite-plus';
import { defineConfig } from 'vite-plus';

export default defineConfig({
  fmt: {
    singleQuote: true,
    trailingComma: 'all',
    printWidth: 80,
    sortPackageJson: false,
    ignorePatterns: [
      // Only the telescope and waterfall packages use a formatter.
      '/*',
      '!/packages/',
      '/packages/telescope-web/**',
      '**/dist/**',
      '**/dist-demo/**',
      // Pages that the browser tests load as they are.
      'packages/telescope/tests/**',
      // `npm run gen-demo` writes chart HTML into these pages.
      'packages/waterfall/public/index.html',
      'packages/waterfall/public/interactive.html',
    ],
    overrides: [
      {
        files: ['packages/telescope/**'],
        options: { arrowParens: 'avoid' },
      },
    ],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      '**/dist/**',
      '**/dist-demo/**',
      '*.config.{js,ts}',
      'packages/*/*.config.{js,ts}',
      'packages/telescope-web/**', // Had no linter before.
    ],
    options: {
      typeAware: true,
      typeCheck: false, // The builds run `tsc`; the tests are not type checked.
    },
    rules: {
      // Carried over from the previous ESLint config.
      'eslint/no-unassigned-vars': 'error',
      'eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],

      'eslint/no-unused-expressions': ['error', { allowTernary: true }],

      // Style only. Enabling these rewrites hundreds of lines and conflicts with open pull requests.
      'eslint/curly': 'off',
      'eslint/no-promise-executor-return': 'off',
      'eslint/object-shorthand': 'off',
      'eslint/prefer-arrow-callback': 'off',
      'eslint/prefer-const': 'off',
      'eslint/prefer-object-has-own': 'off',
      'import/consistent-type-specifier-style': 'off',
      'import/no-namespace': 'off',
      'quality/no-array-filter-map': 'off',
      'quality/no-conditional-empty-object-spread': 'off',
      'typescript/array-type': 'off',
      'unicorn/catch-error-name': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/no-useless-spread': 'off',
      'unicorn/numeric-separators-style': 'off',
      'unicorn/prefer-at': 'off',
      'unicorn/prefer-dom-node-append': 'off',
      'unicorn/prefer-import-meta-properties': 'off',
      'unicorn/prefer-node-protocol': 'off',
      'unicorn/prefer-number-properties': 'off',
      'unicorn/prefer-optional-catch-binding': 'off',
      'unicorn/prefer-string-raw': 'off',
      'unicorn/prefer-string-replace-all': 'off',
      'unicorn/prefer-string-slice': 'off',
      'unicorn/text-encoding-identifier-case': 'off',

      // Existing patterns: parsed JSON, Playwright options, DOM queries and web-features data are
      // asserted or left untyped. Typing them needs its own review.
      'quality/no-chained-type-assertions': 'off',
      'quality/no-unsafe-dictionary-type': 'off',
      'typescript/no-non-null-assertion': 'off',
      'typescript/no-unnecessary-type-assertion': 'off',
      'typescript/no-unsafe-argument': 'off',
      'typescript/no-unsafe-assignment': 'off',
      'typescript/no-unsafe-member-access': 'off',
      'typescript/no-unsafe-return': 'off',
      'typescript/no-unsafe-type-assertion': 'off',
    },
    overrides: [
      {
        files: ['packages/*/__tests__/**'],
        rules: {
          // The test servers pass async handlers to `createServer`.
          'typescript/no-misused-promises': [
            'error',
            { checksVoidReturn: { arguments: false } },
          ],
        },
      },
      {
        // An old CommonJS script that no longer matches the package layout.
        files: ['packages/telescope/support/versioncheck.js'],
        rules: {
          'typescript/no-floating-promises': 'off',
          'typescript/no-require-imports': 'off',
        },
      },
    ],
  },
});
