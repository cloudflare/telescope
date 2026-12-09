import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); }
catch { try { playwright = require(path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); } catch { /* optional browser dependency */ } }

test('anonymous history survives reload; signup Keep stays local and Yes imports only after matching account setup',
  { timeout: 120_000, skip: !playwright && 'Install Playwright locally or globally to run browser integration.' }, async t => {
  const ids = { alice: 'a1000000-0000-4000-8000-000000000001', bob: 'b1000000-0000-4000-8000-000000000001' };
  const imports = [], libraries = new Map(), failures = new Set();
  let failSecondBob = false;
  const accountResult = (who, local, id = `2026_01_01_00_00_00_${ids[who]}`) => ({ ...local, id,
    name: local?.name || 'Existing account capture', description: local?.description || '', url: local?.url || 'https://example.com/',
    capturedAt: local?.capturedAt || '2026-01-01T00:00:00Z', browser: local?.browser || 'Chrome', browserVersion: '', agent: 'Telescope',
    viewport: '1440 × 900', network: 'Unthrottled', timeout: 30_000, advanced: {}, source: 'upload',
    metrics: { lcp: null, cls: null, fcp: null, ttfb: null, load: null }, screenshot: null, hasVideo: false, sample: local?.sample === true,
    location: 'Unavailable', locationDetails: { name: 'Unavailable', geo: 'Unavailable', provider: 'Unavailable', slug: 'Unavailable' },
    artifactSource: { baseUrl: `/web/api/v1/cbt/tests/${id}/artifacts/`, files: ['metrics.json'] } });
  for (const who of Object.keys(ids)) libraries.set(who, [accountResult(who)]);
  const api = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost'), pathname = url.pathname;
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    const who = /corridora_session=(alice|bob)/.exec(req.headers.cookie || '')?.[1];
    const json = (value, status = 200, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(value)); };
    if (pathname === '/web/api/v1/auth/me') return who ? json({ user: { id: ids[who], username: who, email: `${who}@example.com`, is_system_admin: false }, tenants: [], preferences: {}, demo_mode: false }) : json({ error: 'unauthorized' }, 401);
    if (pathname === '/web/api/v1/auth/preview-signup') return json({ ok: true });
    if (pathname === '/web/api/v1/auth/invite') return json({ email: `${url.searchParams.get('token')}@example.com`, username: url.searchParams.get('token'), tenant_name: 'Fixture organization', expired: false });
    if (pathname === '/web/api/v1/auth/accept-invite') return json({ ok: true });
    if (pathname === '/web/api/v1/auth/login') {
      const account = body.username.split('@')[0];
      return ids[account] ? json({ ok: true }, 200, { 'set-cookie': `corridora_session=${account}; Path=/; HttpOnly; SameSite=Lax` }) : json({ error: 'invalid_credentials' }, 401);
    }
    if (pathname === '/web/api/v1/cbt/tests/import') {
      assert.ok(who); assert.equal(req.headers.origin, `http://127.0.0.1:${api.address().port}`);
      const run = body.runs[0]; imports.push({ who, localId: run.id });
      if (who === 'bob' && failSecondBob && imports.filter(item => item.who === 'bob').length === 2 && !failures.has(run.id)) {
        failures.add(run.id); return json({ message: 'Fixture upload retry is required.' }, 503);
      }
      const id = `2026_11_26_10_00_00_${run.id}`;
      const result = accountResult(who, run, id), library = libraries.get(who);
      if (!library.some(item => item.id === id)) library.unshift(result);
      return json({ verified: true, imported: [{ localId: run.id, id, result }] });
    }
    if (pathname === '/web/api/v1/cbt/tests') {
      if (!who) return json({ error: 'unauthorized' }, 401);
      const runs = libraries.get(who); return json({ userId: ids[who], runs, total: runs.length, limit: 100, offset: 0, hasMore: false });
    }
    return json({ message: 'Fixture resource not found' }, 404);
  });
  api.listen(0, '127.0.0.1'); await once(api, 'listening'); t.after(() => new Promise(resolve => api.close(resolve)));
  const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve)); const origin = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['build/index.js'], { cwd: new URL('../', import.meta.url), env: { ...process.env,
    HOST: '127.0.0.1', PORT: String(port), ORIGIN: origin, CORRIDORA_API_URL: `http://127.0.0.1:${api.address().port}`,
    CORRIDORA_TURNSTILE_SITE_KEY: 'fixture-only', TELESCOPE_LOCAL_CONTROLLER: 'false', BODY_SIZE_LIMIT: '4M', NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-12000); });
  t.after(async () => { if (server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); } });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) { try { if ((await fetch(origin + '/cbt')).ok) { ready = true; break; } } catch { /* startup */ } await delay(100); }
  assert.ok(ready, logs);
  const browser = await playwright.chromium.launch({ headless: true }); t.after(() => browser.close());
  const errors = [];
  const context = async () => {
    const value = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    await value.addInitScript(() => { window.turnstile = { render(_container, options) { setTimeout(() => options.callback('fixture-token'), 20); return 'fixture'; }, reset() {}, remove() {} }; });
    const page = await value.newPage(); page.setDefaultTimeout(12_000); page.on('pageerror', error => errors.push(error.message)); return { value, page };
  };
  const open = (page, route) => page.goto(origin + route, { waitUntil: 'networkidle' });
  async function createHistory(page, count) {
    await open(page, '/cbt/run');
    await page.getByRole('textbox', { name: 'Page URL', exact: true }).fill('https://example.com/');
    await page.getByRole('textbox', { name: 'Test name', exact: true }).fill('Anonymous capture');
    await page.getByRole('button', { name: 'Queue sample test', exact: true }).click(); await page.waitForURL('**/cbt/runs/*');
    await page.getByRole('button', { name: 'Start sample capture', exact: true }).click();
    await page.getByRole('button', { name: 'Finish sample capture', exact: true }).click();
    await page.getByRole('link', { name: 'View stored result', exact: true }).waitFor();
    await page.evaluate(count => {
      const key = 'corridora.telescope.history.anonymous.v1', history = JSON.parse(localStorage.getItem(key));
      const original = history.results[0];
      history.results = Array.from({ length: count }, (_, index) => ({ ...original, id: crypto.randomUUID(), name: `Local capture ${index + 1}`, capturedAt: new Date(Date.UTC(2026, 10, 20 + index)).toISOString() }));
      localStorage.setItem(key, JSON.stringify(history));
    }, count);
    await open(page, '/cbt/results');
    await page.reload({ waitUntil: 'networkidle' });
    assert.equal(await page.locator('.page-heading').count(), 0);
    assert.equal(await page.locator('.results-workspace > section').first().getByRole('heading', { name: 'Filters', exact: true }).count(), 1);
    assert.equal(await page.getByRole('table', { name: 'Saved Cross Browser Test (CBT) results', exact: true }).locator('tbody tr').count(), count);
    await page.getByRole('link', { name: 'Local capture 1', exact: true }).click();
    await page.getByText('Saved in this browser only. This run has not been uploaded to your account.', { exact: true }).waitFor();
    await page.getByText('Browser only', { exact: true }).waitFor();
  }
  async function signup(page, who, choice) {
    await open(page, '/cbt/signup');
    await page.getByRole('combobox', { name: 'Previous runs', exact: true }).click();
    await page.getByRole('option', { name: choice === 'sync' ? 'Yes, sync previous runs to my account' : 'No, keep them in this browser', exact: true }).click();
    await page.getByRole('textbox', { name: 'Organization name', exact: true }).fill('Fixture organization');
    await page.getByRole('textbox', { name: 'Administrator email', exact: true }).fill(`${who}@example.com`);
    await page.getByRole('button', { name: 'Create account', exact: true }).click(); await page.getByRole('heading', { name: 'Check your email', exact: true }).waitFor();
    await open(page, `/cbt/accept-invite?token=${who}`);
    await page.getByRole('textbox', { name: 'New password', exact: true }).fill('FixturePassword123!');
    await page.getByRole('textbox', { name: 'Confirm password', exact: true }).fill('FixturePassword123!');
    await page.getByRole('button', { name: 'Join organization', exact: true }).click(); await page.waitForURL('**/cbt/login?**');
  }
  async function login(page, who) {
    await page.getByRole('textbox', { name: 'Username or email', exact: true }).fill(who);
    await page.getByRole('textbox', { name: 'Password', exact: true }).fill('FixturePassword123!');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForURL(origin + '/cbt');
  }
  const kept = await context(); await createHistory(kept.page, 6); await signup(kept.page, 'alice', 'keep'); await login(kept.page, 'alice');
  await open(kept.page, '/cbt/results');
  await kept.page.getByRole('link', { name: 'Existing account capture', exact: true }).waitFor();
  const rows = await kept.page.getByRole('table', { name: 'Saved Cross Browser Test (CBT) results', exact: true }).locator('tbody tr').allTextContents();
  const firstLocal = rows.findIndex(row => row.includes('Local capture'));
  assert.ok(firstLocal > 0); assert.ok(rows.slice(0, firstLocal).some(row => row.includes('Existing account capture')));
  assert.ok(rows.slice(firstLocal).every(row => row.includes('Local capture'))); assert.equal(imports.length, 0);
  assert.equal(await kept.page.evaluate(() => JSON.parse(localStorage.getItem('corridora.telescope.history.anonymous.v1')).results.length), 6);

  const synced = await context(); await createHistory(synced.page, 2); await signup(synced.page, 'bob', 'sync'); assert.equal(imports.length, 0);
  // A different signed-in identity must not consume Bob's explicitly selected signup history.
  await login(synced.page, 'alice'); await open(synced.page, '/cbt'); assert.equal(imports.length, 0);
  await synced.value.clearCookies(); await open(synced.page, '/cbt/login'); failSecondBob = true; await login(synced.page, 'bob');
  await synced.page.getByText('Fixture upload retry is required.', { exact: true }).waitFor();
  assert.equal(await synced.page.evaluate(() => JSON.parse(localStorage.getItem('corridora.telescope.history.anonymous.v1')).results.length), 1);
  await synced.page.getByRole('button', { name: 'Retry history upload', exact: true }).click();
  await synced.page.getByText('Your previous runs have been uploaded to your account.', { exact: true }).waitFor();
  assert.equal(await synced.page.evaluate(() => JSON.parse(localStorage.getItem('corridora.telescope.history.anonymous.v1')).results.length), 0);
  assert.equal(libraries.get('bob').length, 3); assert.equal(new Set(imports.filter(item => item.who === 'bob').map(item => item.localId)).size, 2);
  await open(synced.page, '/cbt/results');
  assert.equal(await synced.page.getByRole('cell', { name: 'This browser', exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  await kept.value.close(); await synced.value.close();
});
