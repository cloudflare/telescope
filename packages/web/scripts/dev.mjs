import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createDevelopmentApi } from './dev-fixtures.mjs';

const { values } = parseArgs({ options: {
  port: { type: 'string', default: '5173' }, open: { type: 'boolean', default: false },
} });
const port = Number(values.port);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('Choose a valid --port.');
const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dashboard = resolve(process.env.CBT_DASHBOARD_PATH || join(web, '../../../app.corridora/src/web/dash'));
const origin = `http://127.0.0.1:${port}`;
// Check before starting either app: a second launcher must not start another
// run-location process that writes to the same SvelteKit generated directory.
const available = await new Promise((resolve, reject) => {
  const probe = createServer();
  probe.once('error', error => error.code === 'EADDRINUSE' ? resolve(false) : reject(error));
  probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
});
if (!available) {
  let existing;
  try {
    // Vite may still be warming its module graph just after binding the port.
    const response = await fetch(`${origin}/__cbt_dev`, { signal: AbortSignal.timeout(5000) });
    if (response.ok) existing = await response.json();
  } catch { /* A different application may own the port. */ }
  if (existing?.product === 'corridora-cbt-development' && existing.web === web) {
    console.log(`CBT is already running at ${origin}/cbt. Use that server, or stop its original command before restarting.`);
    process.exit(0);
  }
  console.error(`Port ${port} is already in use. Stop the existing server, or choose another port with npm run dev -- --port ${port === 65535 ? 5173 : port + 1}.`);
  process.exit(1);
}
for (const directory of [web, dashboard]) {
  try { createRequire(join(directory, 'package.json')).resolve('vite'); }
  catch {
    throw new Error(`Install dependencies in ${directory} first (npm ci). Set CBT_DASHBOARD_PATH if the dashboard checkout is elsewhere.`);
  }
}
const temporary = mkdtempSync(join(tmpdir(), 'cbt-dev-'));
const children = [];
let api;
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
  if (api) { api.closeAllConnections(); await new Promise(resolve => api.close(resolve)); }
  rmSync(temporary, { recursive: true, force: true });
  process.exitCode = code;
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());

async function freePort() {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const selected = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  return selected;
}

async function start(role, cwd, environment) {
  const child = spawn(process.execPath, [join(web, 'scripts/dev-server.mjs')], {
    cwd, env: { ...process.env, ...environment, CBT_DEV_SERVER: role },
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  });
  children.push(child);
  child.on('exit', code => { if (!stopping) void stop(code || 1); });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${role} dev server did not start.`)), 60_000);
    child.once('message', () => { clearTimeout(timeout); resolve(); });
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(`${role} dev server exited (${code}).`)); });
  });
}

try {
  const certificate = join(temporary, 'localhost.pem');
  const key = join(temporary, 'localhost-key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost',
    '-keyout', key, '-out', certificate], { stdio: 'ignore' });
  api = createDevelopmentApi({ key: readFileSync(key), cert: readFileSync(certificate) });
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const apiOrigin = `https://127.0.0.1:${api.address().port}`;
  const runPort = await freePort();
  const runOrigin = `http://127.0.0.1:${runPort}`;
  const base = '/cbt/locations/local';
  const common = {
    CBT_DEV_WEB_ROOT: web,
    NODE_EXTRA_CA_CERTS: certificate, CORRIDORA_API_URL: apiOrigin,
    CORRIDORA_DASHBOARD_URL: origin, PUBLIC_PROD_DASH_URL: origin, PROD_DASH_URL: origin,
    TELESCOPE_LOCATION_PROXY_TOKEN: 'cbt_local_development_gateway_credential',
    OTEL_SDK_DISABLED: 'true', OTEL_TRACING_ENABLED: '0', OTEL_CLIENT_TRACING_ENABLED: '0',
    TELESCOPE_CLIENT_TELEMETRY_ENABLED: 'false',
  };
  await start('run-location', web, {
    ...common, CBT_DEV_PORT: String(runPort), TELESCOPE_LOCAL_UI_BASE: base,
    TELESCOPE_LOCAL_PROFILE: 'run-location', TELESCOPE_LOCAL_MANAGED_RUNS: 'true',
    TELESCOPE_LOCAL_CENTRAL_URL: `${origin}/cbt/results`,
    TELESCOPE_LOCAL_BROWSER: 'chromium', TELESCOPE_LOCAL_BROWSERS: 'chromium,chrome,chrome-beta,canary,edge,firefox,safari',
    TELESCOPE_LOCAL_CONTROLLER_URL: apiOrigin, TELESCOPE_LOCAL_TOKEN: 'cbt_local_development_controller_credential',
    TELESCOPE_MANAGED_RELAY_TOKEN: 'cbt_local_development_managed_relay_credential',
    TELESCOPE_MANAGED_OPERATOR_ONLY: 'false',
  });
  await start('dashboard', dashboard, {
    ...common, CBT_DEV_PORT: String(port), CBT_DEV_OPEN: String(values.open), CBT_DEV_RUN_ORIGIN: runOrigin,
    TELESCOPE_RUN_LOCATIONS_JSON: JSON.stringify([{ slug: 'local', name: 'Local development', upstream: runOrigin,
      browsers: ['Chromium', 'Google Chrome', 'Firefox', 'Safari'] }]),
  });
  console.log(`\nCBT development: ${origin}/cbt\nRun Test: ${origin}${base}/run\nUsing production page components with local fixture data. No tests are submitted to production.\n`);
} catch (error) {
  console.error(error.message);
  await stop(1);
}
