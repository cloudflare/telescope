import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { publishPackages } from './publish-packages.mjs';

const workspaces = ['packages/waterfall', 'packages/telescope'];
const manifests = workspaces.map(workspace =>
  JSON.parse(
    readFileSync(new URL(`../${workspace}/package.json`, import.meta.url)),
  ),
);
const ok = { status: 0, stdout: '', stderr: '' };
const missing = { status: 1, stdout: '{"error":{"code":"E404"}}', stderr: '' };

test('publishes only the two allowed packages and reports tags to Changesets', () => {
  const calls = [];
  publishPackages({
    run(command, args) {
      calls.push([command, args]);
      return args[0] === 'view' ? missing : ok;
    },
  });
  assert.deepEqual(
    calls
      .filter(([command, args]) => command === 'npm' && args[0] === 'publish')
      .map(([, args]) => args[args.indexOf('--workspace') + 1]),
    workspaces,
  );
  assert.deepEqual(
    calls.filter(([command]) => command === 'git').map(([, args]) => args[2]),
    manifests.map(({ name, version }) => `${name}@${version}`),
  );
});

test('skips published versions on a repeated or partially completed release', () => {
  const calls = [];
  publishPackages({
    run(command, args) {
      calls.push([command, args]);
      const manifest = manifests.find(({ name }) => name === args[1]);
      return { ...ok, stdout: JSON.stringify([manifest.version]) };
    },
  });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(([, args]) => args[0] === 'view'));
});

test('fails closed on registry errors instead of attempting a publish', () => {
  const calls = [];
  assert.throws(
    () =>
      publishPackages({
        run(command, args) {
          calls.push([command, args]);
          return {
            status: 1,
            stdout: '{"error":{"code":"E403"}}',
            stderr: 'Forbidden',
          };
        },
      }),
    /Cannot check/,
  );
  assert.equal(calls.length, 1);
});

test('stops after a failed publish without creating tags or publishing the next package', () => {
  const calls = [];
  assert.throws(
    () =>
      publishPackages({
        run(command, args) {
          calls.push([command, args]);
          return args[0] === 'view' ? missing : { ...ok, status: 1 };
        },
      }),
    /Publishing .* failed/,
  );
  assert.equal(calls.length, 2);
});

test('dry runs pass --dry-run to npm and never create git tags', () => {
  const calls = [];
  publishPackages({
    dryRun: true,
    run(command, args) {
      calls.push([command, args]);
      return args[0] === 'view' ? missing : ok;
    },
  });
  assert.ok(calls.every(([command]) => command === 'npm'));
  const publishes = calls.filter(([, args]) => args[0] === 'publish');
  assert.equal(publishes.length, 2);
  assert.ok(publishes.every(([, args]) => args.includes('--dry-run')));
});
