import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ROOT } from './helpers.js';

interface PackedFile {
  path: string;
  mode: number;
}

interface PackedPackage {
  filename: string;
  files: PackedFile[];
}

describe('Installed npm package', () => {
  let directory: string;
  let consumer: string;
  let packed: PackedPackage;

  function run(command: string, args: string[], cwd = consumer): string {
    const result = spawnSync(command, args, {
      cwd,
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, npm_config_update_notifier: 'false' },
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`${command} failed: ${result.stderr}\n${result.stdout}`);
    }
    return result.stdout;
  }

  beforeAll(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), 'waterfall-package-'));
    const source = path.join(directory, 'source');
    const included = new Set([
      'package.json',
      'tsconfig.json',
      'vite.lib.config.ts',
      'src',
      'README.md',
      'LICENSE',
      'LICENSE-APACHE',
      'NOTICE',
    ]);
    cpSync(ROOT, source, {
      recursive: true,
      filter: (filename) =>
        filename === ROOT ||
        included.has(path.relative(ROOT, filename).split(path.sep)[0]!),
    });
    symlinkSync(
      path.resolve(ROOT, '../../node_modules'),
      path.join(source, 'node_modules'),
      'dir',
    );
    expect(existsSync(path.join(source, 'dist'))).toBe(false);
    const artifacts = path.join(directory, 'artifacts');
    mkdirSync(artifacts);
    const cache = path.join(directory, 'npm-cache');
    // Build output from lifecycle scripts may share npm's stdout. Inspect the
    // resulting package separately so JSON parsing works across npm versions.
    run(
      'npm',
      ['pack', '--pack-destination', artifacts, '--cache', cache],
      source,
    );
    const output = JSON.parse(
      run(
        'npm',
        ['pack', '--dry-run', '--ignore-scripts', '--json', '--cache', cache],
        source,
      ),
    ) as PackedPackage[] | Record<string, PackedPackage>;
    packed = Object.values(output)[0]!;
    expect(readdirSync(artifacts)).toContain(packed.filename);

    consumer = path.join(directory, 'consumer');
    mkdirSync(consumer);
    writeFileSync(
      path.join(consumer, 'package.json'),
      '{"private":true,"type":"module"}\n',
    );
    run('npm', [
      'install',
      path.join(artifacts, packed.filename),
      '--ignore-scripts',
      '--offline',
      '--no-audit',
      '--no-fund',
      '--cache',
      cache,
    ]);
  }, 60_000);

  afterAll(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  it('builds a complete tarball without existing dist files', () => {
    const files = packed.files.map((file) => file.path);
    expect(files).toEqual(
      expect.arrayContaining([
        'dist/cli.js',
        'dist/index.js',
        'dist/index.d.ts',
        'dist/render.js',
        'dist/render.d.ts',
        'dist/waterfall.js',
        'dist/waterfall.css',
        'LICENSE',
        'NOTICE',
        'README.md',
      ]),
    );
    expect(
      packed.files.find((file) => file.path === 'dist/cli.js')!.mode & 0o111,
    ).not.toBe(0);
    expect(files.some((filename) => filename.startsWith('src/'))).toBe(false);
  });

  it('runs the documented Node renderer example without browser globals', () => {
    cpSync(
      path.join(ROOT, 'public/demo.har'),
      path.join(consumer, 'pageload.har'),
    );
    const readme = readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    const example = readme.match(/```js\n([\s\S]*?)```/)![1]!;
    const output = run(process.execPath, [
      '--input-type=module',
      '-e',
      `${example}
      if (typeof HTMLElement !== 'undefined') throw new Error('Unexpected DOM');
      if (!html.includes('wf-row')) throw new Error('No rendered requests');
      console.log('rendered');
    `,
    ]);
    expect(output.trim()).toBe('rendered');
  });

  it('exposes usable TypeScript declarations for the Node renderer', () => {
    const filename = path.join(consumer, 'render.ts');
    writeFileSync(
      filename,
      `
      import { renderToHTML } from '@corridora/waterfall/render';
      import type { Har } from '@corridora/waterfall';
      export function render(har: Har): string { return renderToHTML(har); }
    `,
    );
    run(process.execPath, [
      path.resolve(ROOT, '../../node_modules/typescript/bin/tsc'),
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--module',
      'NodeNext',
      '--moduleResolution',
      'NodeNext',
      '--target',
      'ES2022',
      filename,
    ]);
  });

  it.each(['default', 'no-js', 'attr'])(
    'runs the installed CLI in %s mode',
    (mode) => {
      const destination = path.join(consumer, mode);
      mkdirSync(destination);
      const output = path.join(destination, 'report.html');
      run(process.execPath, [
        path.join(consumer, 'node_modules/@corridora/waterfall/dist/cli.js'),
        ...(mode === 'default' ? [] : [`--${mode}`]),
        path.join(ROOT, 'public/demo.har'),
        output,
      ]);
      expect(existsSync(output)).toBe(true);
      expect(
        existsSync(path.join(destination, 'waterfall/waterfall.css')),
      ).toBe(true);
      expect(existsSync(path.join(destination, 'waterfall/waterfall.js'))).toBe(
        mode !== 'no-js',
      );
      if (mode === 'attr')
        expect(existsSync(path.join(destination, 'demo.har'))).toBe(true);
    },
  );
});
