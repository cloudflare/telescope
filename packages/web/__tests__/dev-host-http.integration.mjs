import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';

async function runLauncher(port) {
  const child = spawn(process.execPath, ['scripts/dev.mjs', '--port', String(port)], {
    cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  const [code] = await once(child, 'exit');
  return { code, output };
}

test('an occupied port fails before launching apps and explains how to choose another port', { timeout: 10_000 }, async t => {
  const occupied = createServer(socket => socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'));
  occupied.listen(0, '127.0.0.1');
  await once(occupied, 'listening');
  t.after(() => occupied.close());
  const { code, output } = await runLauncher(occupied.address().port);
  assert.equal(code, 1);
  assert.match(output, /already in use/);
  assert.match(output, /npm run dev -- --port/);
  assert.doesNotMatch(output, /dev-server\.mjs|Node\.js|dev server exited/);
});

test('npm dev serves production CBT pages and the editable managed run form', { timeout: 120_000 }, async t => {
  const reservation = createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const dev = spawn(process.execPath, ['scripts/dev.mjs', '--port', String(port)], {
    cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  for (const stream of [dev.stdout, dev.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-24_000); });
  t.after(async () => {
    if (dev.exitCode === null) { dev.kill('SIGTERM'); await once(dev, 'exit'); }
  });
  for (let attempt = 0; !logs.includes('CBT development:'); attempt++) {
    assert.equal(dev.exitCode, null, logs);
    assert.ok(attempt < 200, logs);
    await delay(250);
  }
  const repeated = await runLauncher(port);
  assert.equal(repeated.code, 0, repeated.output);
  assert.match(repeated.output, /CBT is already running/);
  assert.equal((await fetch(`${origin}/__cbt_dev`)).status, 200);
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  const demoSignIns = [];
  page.on('request', request => { if (request.url().includes('/auth-api/demo-login')) demoSignIns.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  const failedScripts = [];
  page.on('response', response => {
    if (['script', 'stylesheet'].includes(response.request().resourceType()) && response.status() >= 400)
      failedScripts.push(`${response.status()} ${response.url()}`);
  });
  assert.equal((await page.goto(`${origin}/cbt`)).status(), 200);
  await page.locator('[data-telescope-landing]').waitFor();
  const privacy = page.getByRole('heading', { name: 'Privacy preferences', exact: true });
  await privacy.waitFor();
  const consent = page.getByRole('button', { name: 'Essential only', exact: true });
  await consent.click();
  await privacy.waitFor({ state: 'hidden' });
  assert.equal(await page.getByText('Design preview', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('navigation', { name: 'Cross Browser Test (CBT) navigation' }).count(), 1);

  assert.equal((await page.goto(`${origin}/cbt/locations`)).status(), 200);
  await page.getByText('Local development', { exact: true }).waitFor();
  await page.locator('a[href="/cbt/locations/local/run"]').first().click();
  await page.waitForURL(`${origin}/cbt/locations/local/run`);
  const setup = page.getByRole('region', { name: 'Test setup', exact: true });
  await setup.waitFor();
  // Quota is loaded on mount, so this also proves the proxied form hydrated.
  await page.waitForFunction(() => document.querySelector('[aria-label="Tests remaining"] dd')?.textContent === '100');
  const url = setup.getByRole('textbox', { name: 'URL', exact: true });
  await url.fill('https://example.com/');
  await page.getByText('Advanced settings', { exact: true }).click();
  assert.equal(await page.getByRole('tab', { name: '#runs', exact: true }).isVisible(), true);
  assert.equal(await page.getByRole('tab', { name: 'Scripting (coming soon)', exact: true }).isDisabled(), true);
  await page.getByRole('tab', { name: 'Throttling', exact: true }).click();
  await page.getByRole('group', { name: 'Emulation', exact: true }).waitFor();
  const help = page.getByRole('button', { name: 'About CPU slowdown', exact: true });
  await help.focus();
  await page.getByRole('tooltip').waitFor();
  assert.match(await page.getByRole('tooltip').textContent(), /normal CPU speed/);
  await help.press('Escape');
  await page.getByRole('tooltip').waitFor({ state: 'hidden' });
  if (process.env.CBT_DEV_SCREENSHOT_DIR) {
    await mkdir(process.env.CBT_DEV_SCREENSHOT_DIR, { recursive: true });
    await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); });
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'run-desktop.png'), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator('header.marketing-header').count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'run-mobile.png') });
  const submission = page.waitForResponse(response => response.url() === `${origin}/cbt/locations/local/managed-api/runs`);
  await page.getByRole('button', { name: 'Run test', exact: true }).click();
  assert.equal((await submission).status(), 501);
  await page.getByText('Local development uses fixture data. Browser tests are not executed or submitted to production.', { exact: true }).waitFor();
  assert.equal((await page.goto(`${origin}/cbt/results`)).status(), 200);
  assert.equal(await page.getByText('Design preview', { exact: true }).count(), 0);
  assert.equal((await page.goto(`${origin}/cbt/demo`)).status(), 200);
  await page.getByRole('heading', { name: 'Cross-browser testing demo', exact: true }).waitFor();
  assert.equal(await page.locator('[name="turnstile_token"], .cf-turnstile').count(), 0);
  assert.deepEqual(demoSignIns, [], 'The existing developer account should not sign in again to view the demo.');
  assert.deepEqual(failedScripts, []);
  assert.deepEqual(errors, []);
});
