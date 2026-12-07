import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const registry = 'https://registry.npmjs.org';
const workspaces = ['packages/waterfall', 'packages/telescope'];

function execute(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error) throw result.error;
  return result;
}

/** Publish only the agent and Waterfall; Changesets still versions the monorepo. */
export function publishPackages({ run = execute, dryRun = false } = {}) {
  for (const workspace of workspaces) {
    const { name, version } = JSON.parse(
      readFileSync(new URL(`../${workspace}/package.json`, import.meta.url)),
    );
    const query = run('npm', [
      'view',
      name,
      'versions',
      '--json',
      '--registry',
      registry,
    ]);
    const metadata = JSON.parse(query.stdout || '{}');
    if (query.status !== 0 && metadata.error?.code !== 'E404') {
      throw new Error(`Cannot check ${name}: ${query.stderr || query.stdout}`);
    }
    if (query.status === 0) {
      const versions = Array.isArray(metadata) ? metadata : [metadata];
      if (!versions.every(value => typeof value === 'string')) {
        throw new Error(`Invalid registry version list for ${name}`);
      }
      if (versions.includes(version)) {
        console.log(`${name}@${version} is already published`);
        continue;
      }
    }

    const publication = run('npm', [
      'publish',
      '--workspace',
      workspace,
      '--access',
      'public',
      '--registry',
      registry,
      ...(dryRun ? ['--dry-run'] : []),
    ]);
    process.stdout.write(publication.stdout || '');
    process.stderr.write(publication.stderr || '');
    if (publication.status !== 0)
      throw new Error(`Publishing ${name}@${version} failed`);
    if (dryRun) continue;

    const tag = `${name}@${version}`;
    const tagged = run('git', ['tag', '-a', tag, '-m', tag]);
    if (tagged.status !== 0)
      throw new Error(`Tagging ${tag} failed: ${tagged.stderr}`);
    // changesets/action@v1.7.0 uses this output to push tags and create releases.
    console.log(`New tag: ${tag}`);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--dry-run'))
    throw new Error('Only --dry-run is supported');
  publishPackages({ dryRun: args.includes('--dry-run') });
}
