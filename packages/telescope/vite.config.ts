import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    // One output file per source file, as published before.
    entry: ['{src,processors}/**/*.ts', '!**/*.d.ts'],
    root: '.',
    unbundle: true,
    fixedExtension: false,
    target: 'es2022',
    sourcemap: true,
    dts: { sourcemap: true },
    copy: [
      { from: 'src/templates', to: 'dist/src' },
      { from: 'processors/templates', to: 'dist/processors' },
    ],
  },
  test: {
    testTimeout: 10_000,
    maxWorkers: 1,
    coverage: {
      provider: 'v8',
    },
    include: ['__tests__/**/*.test.ts'],
  },
});
