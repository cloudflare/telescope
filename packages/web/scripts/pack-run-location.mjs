import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = fileURLToPath(new URL('../', import.meta.url));
const repo = fileURLToPath(new URL('../../../', import.meta.url));
if (process.argv.length !== 3 || !process.env.TELESCOPE_LOCAL_UI_BASE) {
  throw new Error('Supply TELESCOPE_LOCAL_UI_BASE and a destination path for ui.tar.gz.');
}

const output = resolve(process.argv[2]);
mkdirSync(dirname(output), { recursive: true });
const staging = mkdtempSync(join(dirname(output), '.cbt-run-location-'));
try {
  execFileSync('npm', ['run', 'build'], { cwd: workspace, stdio: 'inherit' });

  const web = JSON.parse(readFileSync(join(workspace, 'package.json'), 'utf8'));
  const runtime = {
    name: web.name,
    version: web.version,
    private: true,
    type: web.type,
    license: web.license,
    engines: web.engines,
    dependencies: web.dependencies,
  };
  writeFileSync(join(staging, 'package.json'), JSON.stringify(runtime, null, 2) + '\n');

  // Prefer the workspace's reviewed dependency resolutions. npm removes entries
  // that the standalone manifest does not use and resolves the registry package
  // for Waterfall where the workspace lock had a link to local source.
  const workspaceLock = JSON.parse(readFileSync(join(repo, 'package-lock.json'), 'utf8'));
  const packages = { '': runtime };
  for (const [name, details] of Object.entries(workspaceLock.packages)) {
    if (name.startsWith('node_modules/') && !details.link) packages[name] = details;
  }
  for (const [name, details] of Object.entries(workspaceLock.packages)) {
    if (name.startsWith('packages/web/node_modules/') && !details.link) {
      packages[name.slice('packages/web/'.length)] = details;
    }
  }
  const lockPath = join(staging, 'package-lock.json');
  writeFileSync(lockPath, JSON.stringify({
    name: runtime.name,
    version: runtime.version,
    lockfileVersion: workspaceLock.lockfileVersion,
    requires: true,
    packages,
  }, null, 2) + '\n');

  const npmEnv = { ...process.env };
  delete npmEnv.npm_config_local_prefix;
  execFileSync('npm', ['install', '--package-lock-only', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: staging,
    env: npmEnv,
    stdio: 'inherit',
  });

  // Prepublication checks can resolve the scoped npm packages through a local
  // preview registry. Preserve the integrity and use their deployment URLs.
  const releaseLock = JSON.parse(readFileSync(lockPath, 'utf8'));
  for (const [name, details] of Object.entries(releaseLock.packages)) {
    if (!name.startsWith('node_modules/@corridora/') || !details.resolved) continue;
    const tarball = new URL(details.resolved);
    if (tarball.hostname === '127.0.0.1' || tarball.hostname === 'localhost') {
      details.resolved = new URL(tarball.pathname, 'https://registry.npmjs.org').href;
    }
  }
  writeFileSync(lockPath, JSON.stringify(releaseLock, null, 2) + '\n');

  cpSync(join(workspace, 'build'), join(staging, 'build'), { recursive: true });
  copyFileSync(join(workspace, 'LICENSE'), join(staging, 'build', 'LICENSE'));
  copyFileSync(join(workspace, 'NOTICE'), join(staging, 'build', 'NOTICE'));
  copyFileSync(join(workspace, 'Dockerfile.run-location'), join(staging, 'Dockerfile.run-location'));
  const archive = join(staging, 'ui.tar.gz');
  execFileSync('tar', ['-czf', archive, '-C', staging, 'build', 'package.json', 'package-lock.json', 'Dockerfile.run-location'], {
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  });
  renameSync(archive, output);
  console.log(output);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
