import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { DEVELOPMENT_REPORT, DEVELOPMENT_JOURNEY } from '../scripts/dev-fixtures.mjs';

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
    cwd: new URL('../', import.meta.url), env: { ...process.env, CBT_DEV_HISTORY_FIXTURES: 'true' }, stdio: ['ignore', 'pipe', 'pipe'],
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
  const chargePanel = setup.getByRole('region', { name: /^Run count breakdown/ });
  const chargeExpand = chargePanel.getByRole('button', { name: /^Expand Run count breakdown/ });
  assert.equal(await chargeExpand.getAttribute('aria-expanded'), 'false');
  assert.equal(await chargePanel.locator('.charge-breakdown').isVisible(), false);
  assert.equal(await chargePanel.evaluate(panel => panel.closest('.options').lastElementChild === panel.closest('.sub-panel-disclosure')), true);
  const extraBounds = await setup.getByRole('group', { name: 'Extra', exact: true }).boundingBox();
  const submitBounds = await setup.getByRole('button', { name: 'Run test', exact: true }).boundingBox();
  assert.ok(Math.abs(extraBounds.width - submitBounds.width) < 1);
  assert.ok(submitBounds.y >= extraBounds.y + extraBounds.height);
  await chargeExpand.click();
  assert.equal(await chargePanel.locator('.charge-breakdown').isVisible(), true);
  await chargePanel.getByRole('button', { name: /^Collapse Run count breakdown/ }).click();
  await page.getByRole('button', { name: 'Expand Advanced settings', exact: true }).click();
  assert.equal(await page.getByRole('tab', { name: 'Runs', exact: true }).isVisible(), true);
  const runsPanel = page.getByRole('tabpanel', { name: 'Runs', exact: true });
  const general = runsPanel.getByRole('group', { name: 'General', exact: true });
  const timing = runsPanel.getByRole('group', { name: 'Timing', exact: true });
  await general.getByRole('spinbutton', { name: 'Number of runs', exact: true }).fill('2');
  await general.getByRole('checkbox', { name: 'Enable debug logging', exact: true }).check();
  await timing.getByRole('spinbutton', { name: 'Timeout', exact: true }).fill('45');
  await timing.getByRole('spinbutton', { name: 'Filmstrip frame rate', exact: true }).fill('24');
  assert.equal(await general.getByRole('spinbutton', { name: 'Timeout', exact: true }).count(), 0);
  assert.equal(await timing.getByRole('checkbox').count(), 0);
  assert.ok((await timing.boundingBox()).y >= (await general.boundingBox()).y + (await general.boundingBox()).height);
  if (process.env.CBT_DEV_SCREENSHOT_DIR) {
    await mkdir(process.env.CBT_DEV_SCREENSHOT_DIR, { recursive: true });
    await page.evaluate(() => { document.activeElement?.blur(); });
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'runs-desktop.png'), fullPage: true });
  }
  assert.equal(await page.getByRole('tab', { name: 'Scripting (coming soon)', exact: true }).isDisabled(), true);
  await page.getByRole('tab', { name: 'Throttling', exact: true }).click();
  await page.getByRole('group', { name: 'Emulation', exact: true }).waitFor();
  const throttlingFieldsets = page.locator('.throttling-fields > fieldset');
  const viewportBounds = await throttlingFieldsets.nth(0).boundingBox();
  const emulationBounds = await throttlingFieldsets.nth(1).boundingBox();
  assert.ok(emulationBounds.y >= viewportBounds.y + viewportBounds.height, 'Advanced fieldsets stack vertically.');
  const settingsHeight = (await page.locator('.advanced-settings').boundingBox()).height;
  await page.getByRole('tab', { name: 'Browser', exact: true }).click();
  assert.equal((await page.locator('.advanced-settings').boundingBox()).height, settingsHeight);
  await page.getByRole('tab', { name: 'Throttling', exact: true }).click();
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
  const mobileViewport = await throttlingFieldsets.nth(0).boundingBox();
  const mobileEmulation = await throttlingFieldsets.nth(1).boundingBox();
  assert.ok(mobileEmulation.y >= mobileViewport.y + mobileViewport.height, 'Narrow screens stack the fieldsets.');
  await page.getByRole('tab', { name: 'Runs', exact: true }).click();
  assert.ok((await timing.boundingBox()).y >= (await general.boundingBox()).y + (await general.boundingBox()).height);
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'runs-mobile.png'), fullPage: true });
  await page.getByRole('tab', { name: 'Throttling', exact: true }).click();
  assert.equal(await page.locator('header.marketing-header').count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'run-mobile.png') });
  const submission = page.waitForResponse(response => response.url() === `${origin}/cbt/locations/local/managed-api/runs`);
  await page.getByRole('button', { name: 'Run test', exact: true }).click();
  const submissionResponse = await submission;
  assert.equal(submissionResponse.status(), 501);
  const submitted = submissionResponse.request().postDataJSON();
  assert.equal(submitted.runCount, 2);
  assert.equal(submitted.debug, true);
  assert.equal(submitted.timeout, 45_000);
  assert.equal(submitted.frameRate, 24);
  await page.getByText('Local development uses fixture data. Browser tests are not executed or submitted to production.', { exact: true }).waitFor();
  assert.equal((await page.goto(`${origin}/cbt/results`)).status(), 200);
  assert.equal(await page.locator('.page-heading').count(), 0);
  assert.equal(await page.locator('.telescope-history .history-controls').getByRole('heading', { name: 'Filters', exact: true }).count(), 1);
  assert.equal(await page.getByText('Your Cross Browser Test (CBT) test runs', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Design preview', { exact: true }).count(), 0);
  await page.waitForLoadState('networkidle');
  await page.setViewportSize({ width: 1280, height: 900 });
  const completed = page.getByRole('tabpanel', { name: 'Completed', exact: true });
  await completed.getByRole('table').waitFor();
  assert.equal(await completed.getByRole('row').count(), 26);
  const layout = completed.getByRole('group', { name: 'Results layout', exact: true });
  await layout.getByRole('button', { name: 'Grid', exact: true }).click();
  const grid = completed.getByRole('list', { name: 'Completed test results', exact: true });
  await grid.waitFor();
  assert.equal(await grid.locator(':scope > li').count(), 25);
  assert.equal(await completed.getByRole('table').count(), 0);
  await grid.getByRole('checkbox').nth(0).check();
  await grid.getByRole('checkbox').nth(1).check();
  await completed.getByRole('link', { name: 'Compare two runs', exact: true }).waitFor();
  await layout.getByRole('button', { name: 'List', exact: true }).click();
  await completed.getByRole('table').waitFor();
  assert.equal(await completed.getByRole('checkbox', { checked: true }).count(), 2, 'Comparison survives layout changes.');
  await layout.getByRole('button', { name: 'Grid', exact: true }).click();
  await completed.getByRole('link', { name: 'Next', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('offset') === '25');
  assert.equal(await grid.locator(':scope > li').count(), 6);
  await page.reload({ waitUntil: 'networkidle' });
  await grid.waitFor();
  assert.equal(await layout.getByRole('button', { name: 'Grid', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await grid.locator(':scope > li').count(), 6, 'Grid keeps the same server pagination after reload.');
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'results-grid-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'results-grid-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await completed.getByRole('link', { name: 'Previous', exact: true }).click();
  await page.waitForURL(url => !url.searchParams.has('offset'));
  assert.equal(await grid.locator(':scope > li').count(), 25);
  const resultTabs = page.getByRole('tablist', { name: 'Test results', exact: true });
  await resultTabs.getByRole('tab', { name: 'Pending (31)', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('tab') === 'pending');
  const pending = page.getByRole('tabpanel', { name: 'Pending (31)', exact: true });
  await pending.getByRole('table').waitFor();
  assert.equal(await pending.getByRole('row').count(), 26);
  assert.equal(await page.getByRole('group', { name: 'Results layout', exact: true }).count(), 0);
  await resultTabs.getByRole('tab', { name: 'Completed', exact: true }).click();
  await grid.waitFor();
  assert.equal(await layout.getByRole('button', { name: 'Grid', exact: true }).getAttribute('aria-pressed'), 'true', 'Returning to Completed keeps its layout.');
  await layout.getByRole('button', { name: 'List', exact: true }).click();
  await completed.getByRole('table').waitFor();
  await resultTabs.getByRole('tab', { name: 'Pending (31)', exact: true }).click();
  await pending.getByRole('table').waitFor();
  await pending.getByRole('link', { name: 'Next', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('pending_offset') === '25');
  assert.equal(await pending.getByRole('row').count(), 7);
  assert.equal(await pending.getByRole('link', { name: 'Next', exact: true }).count(), 0);
  await resultTabs.getByRole('tab', { name: 'Failed', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('tab') === 'failed');
  const failed = page.getByRole('tabpanel', { name: 'Failed', exact: true });
  await failed.getByRole('table').waitFor();
  assert.equal(await failed.getByRole('row').count(), 26);
  assert.equal(await page.getByRole('group', { name: 'Results layout', exact: true }).count(), 0);
  await failed.getByRole('link', { name: 'Next', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('run_offset') === '25');
  assert.equal(await failed.getByRole('row').count(), 7);
  await page.getByRole('combobox', { name: 'Browser', exact: true }).click();
  for (const name of ['Chromium', 'Google Chrome', 'Google Chrome Beta', 'Chrome Canary', 'Microsoft Edge', 'Firefox', 'Safari (WebKit)'])
    assert.equal(await page.getByRole('option', { name, exact: true }).count(), 1);
  await page.getByRole('option', { name: 'All browsers', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Test', exact: true }).fill('Name-only needle');
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('url') === 'Name-only needle');
  assert.equal(await failed.getByRole('table').count(), 0, 'Names must not match the URL-only filter.');
  await page.getByRole('searchbox', { name: 'Test', exact: true }).fill('target.example');
  await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('url') === 'target.example');
  assert.equal(await failed.getByRole('row').count(), 26);
  await failed.getByRole('link', { name: 'Next', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('run_offset') === '25');
  assert.equal(await failed.getByRole('row').count(), 2);
  assert.equal(new URL(page.url()).searchParams.get('url'), 'target.example');
  await page.getByRole('button', { name: '30 Min', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('from') === '30m');
  assert.equal(new URL(page.url()).searchParams.has('run_offset'), false);
  assert.equal(new URL(page.url()).searchParams.get('url'), 'target.example');
  assert.equal(await page.getByRole('combobox', { name: 'Status', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Remove Test filter', exact: true }).click();
  await page.waitForURL(url => !url.searchParams.has('url') && url.searchParams.get('tab') === 'failed');
  await resultTabs.getByRole('tab', { name: /^Pending / }).click();
  await page.waitForURL(url => url.searchParams.get('tab') === 'pending');
  await page.getByRole('tabpanel', { name: /^Pending / }).getByRole('table').waitFor();
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'results-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'results-mobile.png') });
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal((await page.goto(`${origin}/cbt/results/${DEVELOPMENT_REPORT}?view=owner`)).status(), 200);
  await page.waitForLoadState('networkidle');
  const navigation = page.getByRole('group', { name: 'Result navigation', exact: true });
  assert.deepEqual(await navigation.locator(':scope > a, :scope > button').allTextContents(), ['Back to results list', 'Share']);
  const visibilityRequests = [];
  let rejectSharing = true;
  await page.route('**/api/cbt/tests/*/visibility', route => {
    visibilityRequests.push(route.request().postDataJSON());
    return rejectSharing ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Sharing is temporarily unavailable.' }) }) : route.continue();
  });
  await navigation.getByRole('button', { name: 'Share', exact: true }).click();
  const sharing = page.getByRole('dialog', { name: 'Share report', exact: true });
  await sharing.getByText('This will make the test public, is this good with you?', { exact: true }).waitFor();
  assert.equal(await sharing.getByRole('textbox', { name: 'Public report link', exact: true }).count(), 0);
  await sharing.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.deepEqual(visibilityRequests, []);
  await navigation.getByRole('button', { name: 'Share', exact: true }).click();
  await sharing.getByRole('button', { name: 'Make public', exact: true }).click();
  await sharing.getByText('Sharing is temporarily unavailable.', { exact: true }).waitFor();
  assert.equal(await sharing.getByRole('textbox', { name: 'Public report link', exact: true }).count(), 0);
  rejectSharing = false;
  await sharing.getByRole('button', { name: 'Make public', exact: true }).click();
  await sharing.getByRole('textbox', { name: 'Public report link', exact: true }).waitFor();
  assert.deepEqual(visibilityRequests, [{ publicResult: true, visibilityRevision: 0 }, { publicResult: true, visibilityRevision: 0 }]);
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'report-share.png') });
  await sharing.getByRole('button', { name: 'Close', exact: true }).click();
  await page.reload();
  await page.waitForLoadState('networkidle');
  await navigation.getByRole('button', { name: 'Share', exact: true }).click();
  await sharing.getByRole('textbox', { name: 'Public report link', exact: true }).waitFor();
  assert.equal(await sharing.getByRole('button', { name: 'Make public', exact: true }).count(), 0);
  assert.equal(visibilityRequests.length, 2, 'An already-public report must not request another visibility change.');
  await sharing.getByRole('button', { name: 'Close', exact: true }).click();
  const artifactRequests = [];
  page.on('request', request => { if (request.url().includes(`${DEVELOPMENT_JOURNEY}/artifacts/`)) artifactRequests.push(new URL(request.url()).pathname); });
  assert.equal((await page.goto(`${origin}/cbt/results/${DEVELOPMENT_JOURNEY}?view=owner`)).status(), 200);
  await page.waitForLoadState('networkidle');
  const journey = page.locator('section.panel').filter({ has: page.getByRole('heading', { name: 'First and repeat views', exact: true }) });
  await journey.waitFor();
  const cards = journey.locator('.journey-step');
  assert.equal(await cards.count(), 2);
  assert.equal(await cards.nth(0).locator('time').getAttribute('datetime'), '2026-12-08T12:00:00.000Z');
  assert.equal(await cards.nth(1).locator('time').getAttribute('datetime'), '2026-12-08T12:00:03.000Z');
  assert.match(await cards.nth(1).locator('time').textContent(), /12:00:03/);
  for (const card of await cards.all()) assert.match(await card.textContent(), /chromium 142/);
  assert.equal(await cards.nth(0).locator('.step-url').textContent(), 'https://example.test/first');
  assert.equal(await cards.nth(1).locator('.step-url').textContent(), 'https://example.test/repeat');
  const reportTabs = page.getByRole('tablist', { name: 'Performance report', exact: true });
  const initialTabs = await reportTabs.boundingBox();
  const tabContent = page.locator('.report-tab-content');
  const initialHeight = (await tabContent.boundingBox()).height;
  const baselineRequests = artifactRequests.length;
  for (const name of ['Insights', 'All Metrics', 'Waterfall', 'Summary']) {
    await reportTabs.getByRole('tab', { name, exact: true }).click();
    await page.waitForLoadState('networkidle');
    assert.equal((await reportTabs.boundingBox()).y, initialTabs.y, `The selector must stay above ${name}.`);
    assert.equal((await tabContent.boundingBox()).height, initialHeight, `${name} must keep the shared content height.`);
    await journey.getByRole('heading', { name: 'First and repeat views', exact: true }).waitFor();
  }
  assert.equal(artifactRequests.length, baselineRequests, 'Changing tabs must reuse saved artifacts.');
  await reportTabs.getByRole('tab', { name: 'Insights', exact: true }).click();
  await page.getByText('111 observed bytes · 1/1 requests with transfer sizes.', { exact: true }).waitFor();
  let releaseRepeat;
  const repeatGate = new Promise(resolve => { releaseRepeat = resolve; });
  await page.route(`**/${DEVELOPMENT_JOURNEY}/artifacts/steps/0002/metrics.json`, async route => { await repeatGate; await route.continue(); });
  await journey.getByRole('link', { name: '2. Repeat view', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('step') === '0002');
  await page.locator('.navigation-progress .progress-track').waitFor();
  await journey.getByRole('heading', { name: 'First and repeat views', exact: true }).waitFor();
  assert.equal((await reportTabs.boundingBox()).y, initialTabs.y);
  assert.equal((await tabContent.boundingBox()).height, initialHeight);
  assert.equal(await page.getByRole('heading', { name: /Loading.*artifacts/i }).count(), 0);
  releaseRepeat();
  await page.getByText('222 observed bytes · 1/1 requests with transfer sizes.', { exact: true }).waitFor();
  await page.waitForLoadState('networkidle');
  await journey.getByRole('link', { name: '1. First view', exact: true }).click();
  await page.getByText('111 observed bytes · 1/1 requests with transfer sizes.', { exact: true }).waitFor();
  await page.waitForLoadState('networkidle');
  for (const count of Object.values(artifactRequests.reduce((counts, path) => ({ ...counts, [path]: (counts[path] ?? 0) + 1 }), {})))
    assert.equal(count, 1, 'Each successfully loaded artifact must be requested once per report.');
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'report-journey-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const mobileTabs = await reportTabs.boundingBox();
  for (const name of ['Summary', 'Insights']) {
    await reportTabs.getByRole('tab', { name, exact: true }).click();
    await page.waitForLoadState('networkidle');
    assert.equal((await reportTabs.boundingBox()).y, mobileTabs.y);
  }
  if (process.env.CBT_DEV_SCREENSHOT_DIR)
    await page.screenshot({ path: join(process.env.CBT_DEV_SCREENSHOT_DIR, 'report-journey-mobile.png'), fullPage: true });
  assert.equal((await page.goto(`${origin}/cbt/demo`)).status(), 200);
  await page.getByRole('heading', { name: 'Cross-browser testing demo', exact: true }).waitFor();
  assert.equal(await page.locator('[name="turnstile_token"], .cf-turnstile').count(), 0);
  assert.deepEqual(demoSignIns, [], 'The existing developer account should not sign in again to view the demo.');
  assert.deepEqual(failedScripts, []);
  assert.deepEqual(errors, []);
});
