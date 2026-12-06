import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch {
  try { ({ chromium } = createRequire(import.meta.url)(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright'))); }
  catch { /* The account HTTP checks still run without the optional browser dependency. */ }
}

test('built Telescope reuses account pages and fixed Corridora account actions locally', { timeout: 45_000 }, async t => {
  const userId = 'b1000000-0000-4000-8000-000000000001', tenantId = 'a1000000-0000-4000-8000-000000000001', keyId = 'd1000000-0000-4000-8000-000000000001';
  let fullName = 'Telescope account fixture', role = 'tenant_admin', demo = false;
  const stamp = '2026-11-01T10:00:00Z', calls = [];
  const orgKey = { id: keyId, name: 'Telescope automation', status: 'active', created_at: stamp, type: 'Organization', role: 'view', owner_username: null };
  const api = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    calls.push({ path, method: req.method, cookie: req.headers.cookie, body });
    const json = (data, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (path === '/web/api/v1/auth/me') {
      if (req.method === 'PATCH') { if (typeof body.full_name === 'string') fullName = body.full_name; return json({ user: { id: userId, username: 'alice', full_name: fullName, has_avatar: true } }); }
      const tenant = { id: tenantId, name: 'Fixture organization', slug: 'fixture', role, is_member: true };
      return json({ user: { id: userId, username: 'alice', full_name: fullName, is_system_admin: false, has_avatar: true }, tenants: [tenant], selected_tenant_id: tenantId, selected_tenant: tenant, preferences: {}, demo_mode: demo });
    }
    if (path === '/web/api/v1/user/api-key') return json({ api_key: { id: keyId, label: 'My personal key', status: 'active', created_at: stamp, token: 'never-on-read-fixture' } });
    if (path === '/web/api/v1/platform/overview') return json({ overage_notify_email: true, overage_notify_pct: 80 });
    if (path === '/web/api/v1/platform/api-keys') return req.method === 'POST'
      ? json({ key: orgKey, token: 'one-time-org-fixture' }) : json({ keys: [{ ...orgKey, token: 'never-on-read-fixture' }] });
    if (path === '/web/api/v1/auth/me/avatar') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end('avatar-fixture'); }
    if (path === '/web/api/v1/tenants/select') return json({ ok: true });
    return json({ message: 'Fixture path not found' }, 404);
  });
  api.listen(0, '127.0.0.1'); await once(api, 'listening'); t.after(() => new Promise(resolve => api.close(resolve)));
  const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
  const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['build/index.js'], { cwd: new URL('../', import.meta.url), env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), ORIGIN: origin,
    CORRIDORA_API_URL: `http://127.0.0.1:${api.address().port}`, TELESCOPE_LOCAL_CONTROLLER: 'false', NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-12000); });
  t.after(async () => { if (server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); } });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(origin + '/cbt/login')).ok) { ready = true; break; } } catch { /* wait for local app */ }
    if (server.exitCode !== null) break; await delay(100);
  }
  assert.ok(ready, logs);
  const visit = (path, authenticated = true, init = {}) => fetch(origin + path, { ...init, redirect: 'manual', headers: { ...(authenticated ? { cookie: 'unrelated=private; corridora_session=fixture-session' } : {}), ...init.headers } });
  const post = (path, values, headers = {}) => { const form = new FormData(); for (const [name, value] of Object.entries(values)) form.set(name, value); return visit(path, true, { method: 'POST', headers: { origin, accept: 'text/html', ...headers }, body: form }); };

  for (const path of ['/cbt/profile', '/cbt/keys', '/cbt/profile/avatar']) {
    const response = await visit(path, false); assert.equal(response.status, 303); assert.match(response.headers.get('location'), /^\/cbt\/login\?redirect=/);
  }
  const profile = await visit('/cbt/profile'); assert.equal(profile.status, 200, logs);
  const profileHtml = await profile.text();
  for (const value of ['Telescope account fixture', 'Personal API key', '/cbt/profile/avatar', '/cbt/profile?/selectOrganization', '/cbt/keys']) assert.ok(profileHtml.includes(value), value);
  assert.ok(!profileHtml.includes('never-on-read-fixture'));
  assert.equal(profile.headers.get('cache-control'), 'private, no-store');
  const keys = await visit('/cbt/keys'); assert.equal(keys.status, 200, logs);
  const keysHtml = await keys.text();
  assert.ok(keysHtml.includes('Telescope automation')); assert.ok(keysHtml.includes('Add key'));
  // The shared editor mounts its form only after its trigger is opened.
  assert.ok(!keysHtml.includes('/platform/keys')); assert.ok(!keysHtml.includes('never-on-read-fixture'));

  await t.test('analytics grant persists through profile navigation and profile revocation stops RUM',
    { skip: (!chromium || !process.env.CBT_TEST_RUM_BUNDLE) && 'Supply Playwright and CBT_TEST_RUM_BUNDLE to run the browser integration.' }, async () => {
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext();
      await context.addCookies([{ name: 'corridora_session', value: 'fixture-session', url: origin }]);
      const bundle = await readFile(process.env.CBT_TEST_RUM_BUNDLE, 'utf8');
      // Use the released controller with a local transport fixture. The application
      // still owns every grant and withdrawal through its real shared consent UI.
      await context.addInitScript({ content: bundle + `\nwindow.fixtureRum = window.CorridoraRum.init({
        endpoint: location.origin + '/fixture-otlp', ingestKey: 'fixture-browser-key', serviceName: 'profile-consent-fixture',
        consent: 'pending', plugins: { documentLoad: false, webVitals: false, resources: false, spa: false, errors: false },
      }); window.fixtureDocument = crypto.randomUUID();` });
      const page = await context.newPage();
      const errors = [], exports = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route(origin + '/cbt/profile/avatar', route => route.fulfill({ contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="16" fill="#e8edf4"/><text x="16" y="22" text-anchor="middle" fill="#152032" font-size="16">T</text></svg>' }));
      await page.route(origin + '/consent-probe*', route => route.fulfill({ status: 200, body: 'ok' }));
      await page.route(origin + '/fixture-otlp/v1/*', route => {
        exports.push(JSON.parse(route.request().postData()));
        return route.fulfill({ status: 200, json: {} });
      });
      const noFloatingOpener = async () => assert.equal(await page.getByRole('button', { name: 'Privacy preferences', exact: true }).count(), 0);
      const choice = () => page.evaluate(() => JSON.parse(localStorage.getItem('corridora.analytics-consent.v1'))?.choice);
      const status = () => page.locator('section[aria-labelledby="analytics-profile-title"]');
      const screenshot = async name => {
        if (!process.env.CORRIDORA_CONSENT_SCREENSHOTS_DIR) return;
        await mkdir(process.env.CORRIDORA_CONSENT_SCREENSHOTS_DIR, { recursive: true });
        await page.screenshot({ path: join(process.env.CORRIDORA_CONSENT_SCREENSHOTS_DIR, name + '.png') });
      };
      await page.goto(origin + '/cbt/keys');
      await page.getByRole('heading', { name: 'Privacy preferences', exact: true }).waitFor();
      await noFloatingOpener();
      await screenshot('desktop-initial-preferences');
      assert.equal(await page.evaluate(() => window.CorridoraRum.getConsent()), 'pending');
      assert.deepEqual(exports, []);
      await page.getByRole('button', { name: 'Allow analytics', exact: true }).click();
      await page.waitForFunction(() => window.CorridoraRum.getInitializationStatus() === 'ready');
      assert.equal(await choice(), 'granted');
      await page.evaluate(async () => {
        await fetch('/consent-probe?phase=granted');
        // Fetch instrumentation finishes its span after the response callback.
        await new Promise(resolve => setTimeout(resolve, 30));
        await window.fixtureRum.forceFlush();
      });
      assert.ok(JSON.stringify(exports).includes('/consent-probe'), 'a current grant permits an actual RUM trace');

      const documentId = await page.evaluate(() => window.fixtureDocument);
      await page.getByLabel('Account: Telescope account fixture', { exact: true }).click();
      await page.getByRole('link', { name: 'Profile', exact: true }).click();
      await page.waitForURL(origin + '/cbt/profile');
      await status().getByText('Allowed', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.fixtureDocument), documentId, 'profile navigation keeps the same browser controller');
      await noFloatingOpener();
      await page.reload();
      await status().getByText('Allowed', { exact: true }).waitFor();
      await page.waitForFunction(() => window.CorridoraRum.getInitializationStatus() === 'ready');
      assert.equal(await page.getByRole('button', { name: 'Essential only', exact: true }).count(), 0, 'a saved grant keeps the banner dismissed');
      exports.length = 0;
      await page.getByRole('button', { name: 'Revoke analytics consent', exact: true }).click();
      await status().getByText('Off', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.CorridoraRum.getConsent()), 'denied');
      assert.equal(await choice(), 'denied');
      await page.evaluate(async () => {
        await fetch('/consent-probe?phase=revoked');
        await window.fixtureRum.forceFlush();
        await new Promise(resolve => setTimeout(resolve, 50));
      });
      assert.deepEqual(exports, [], 'revocation prevents further RUM export');
      await page.reload();
      await status().getByText('Off', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.CorridoraRum.getConsent()), 'denied');
      assert.equal(await page.getByRole('button', { name: 'Essential only', exact: true }).count(), 0);
      await noFloatingOpener();
      const manage = page.getByRole('button', { name: 'Manage privacy preferences', exact: true });
      await manage.click();
      const essential = page.getByRole('button', { name: 'Essential only', exact: true });
      await essential.waitFor();
      assert.equal(await essential.evaluate(button => button === document.activeElement), true, 'reopening focuses Essential only');
      await essential.click();
      await essential.waitFor({ state: 'hidden' });
      assert.equal(await manage.evaluate(button => button === document.activeElement), true, 'saving returns focus to the profile control');
      assert.equal(await choice(), 'denied');
      await noFloatingOpener();
      await manage.click();
      await essential.waitFor();
      await page.getByTestId('privacy-preferences').getByRole('button', { name: 'Close', exact: true }).click();
      assert.equal(await manage.evaluate(button => button === document.activeElement), true, 'closing returns focus to the profile control');
      await status().scrollIntoViewIfNeeded();
      await screenshot('desktop-profile-section');
      await page.goto(origin + '/cbt/profile?privacy=preferences');
      await essential.waitFor();
      assert.equal(await choice(), 'denied', 'the privacy query reopens a saved choice without changing it');
      await screenshot('desktop-profile-preferences');
      await page.setViewportSize({ width: 390, height: 844 });
      await screenshot('mobile-profile-preferences');
      const bounds = await page.getByTestId('privacy-preferences').boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.y >= 0 && bounds.y + bounds.height <= 844, 'mobile preferences fit the viewport');
      assert.equal(await essential.isVisible(), true);
      await essential.click();
      await status().scrollIntoViewIfNeeded();
      await screenshot('mobile-profile-section');
      await noFloatingOpener();
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  const saved = await post('/cbt/profile?/profile', { full_name: 'Updated in Telescope', is_system_admin: 'true' });
  assert.equal(saved.status, 200, await saved.text()); assert.equal(fullName, 'Updated in Telescope');
  assert.deepEqual(calls.find(call => call.method === 'PATCH').body, { full_name: 'Updated in Telescope' });
  const beforeCrossOrigin = calls.filter(call => call.method === 'PATCH').length;
  assert.equal((await post('/cbt/profile?/profile', { full_name: 'Forbidden' }, { origin: 'https://evil.test' })).status, 403);
  assert.equal(calls.filter(call => call.method === 'PATCH').length, beforeCrossOrigin);
  assert.equal((await visit('/cbt/profile/avatar')).headers.get('content-type'), 'image/png');
  const created = await post('/cbt/keys?/create&type=api', { organization_id: tenantId, name: orgKey.name, role: 'view' });
  assert.equal(created.status, 200, await created.text());
  const createCall = calls.find(call => call.path === '/web/api/v1/platform/api-keys' && call.method === 'POST'); assert.deepEqual(createCall.body, { name: orgKey.name, role: 'view' });
  role = 'member';
  const reads = calls.filter(call => call.path === '/web/api/v1/platform/api-keys').length;
  const member = await visit('/cbt/keys'); const memberHtml = await member.text(); assert.equal(member.status, 200); assert.ok(!memberHtml.includes('Telescope automation'));
  assert.equal(calls.filter(call => call.path === '/web/api/v1/platform/api-keys').length, reads);
  assert.equal((await post('/cbt/keys?/create&type=api', { organization_id: tenantId, name: 'Forbidden', role: 'admin' })).status, 403);
  demo = true;
  assert.equal((await post('/cbt/profile?/createKey', { label: 'Forbidden' })).status, 403);
  const selected = await post('/cbt/profile?/selectOrganization', { tenant_id: tenantId, redirect: '/cbt/keys' }); assert.equal(selected.status, 303); assert.equal(selected.headers.get('location'), '/cbt/keys');
  assert.ok(calls.every(call => call.cookie === 'corridora_session=fixture-session'));
});
