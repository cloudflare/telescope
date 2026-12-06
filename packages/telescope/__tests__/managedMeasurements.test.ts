import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import playwright from 'playwright';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { BrowserConfig } from '../src/browsers.js';
import { collectCustomMetrics } from '../src/customMetrics.js';
import { launchTest } from '../src/index.js';
import { parseLocalOptions, redactLocalConfig } from '../src/localOptions.js';
import { getPackageVersion } from '../src/packageVersion.js';
import type {
  TelescopeCustomMetric,
  ResultManifest,
  ScenarioManifest,
} from '../src/types.js';

const id = '01234567-1234-4234-8234-1234567890ab';
const browsers = BrowserConfig.getBrowsers();
const received: {
  path: string;
  ua: string;
  cookie: string;
  language: string;
}[] = [];
const server = createServer((request, response) => {
  received.push({
    path: request.url ?? '',
    ua: String(request.headers['user-agent'] ?? ''),
    cookie: String(request.headers.cookie ?? ''),
    language: String(request.headers['accept-language'] ?? ''),
  });
  if (request.url === '/blocking-control') {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(
      '<title>Blocking</title><img src="/pixel.gif?tag=(one)"><img src="/pixelXgif?tag=(one)">',
    );
    return;
  }
  if (request.url === '/cache.css') {
    response.writeHead(200, {
      'content-type': 'text/css',
      'cache-control': 'public,max-age=3600',
    });
    response.end('main { color: black; }');
    return;
  }
  response.writeHead(200, {
    'content-type': 'text/html',
    'cache-control': 'no-store',
  });
  response.end(
    '<!doctype html><title>Managed fixture</title><link rel="stylesheet" href="/cache.css"><main data-ready="yes">Ready</main><script>window.measurement = 0; performance.mark("fixture-ready");</script>',
  );
});
let origin: string;
let directory: string;
const read = (root: string, file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(path.join(root, file), 'utf8')) as Record<
    string,
    unknown
  >;
const definition = (
  id: string,
  source: string,
  type: TelescopeCustomMetric['type'] = 'number',
): TelescopeCustomMetric => ({
  id,
  name: id,
  revision: 1,
  type,
  kind: 'javascript',
  source,
  scope: 'view',
});

beforeAll(async () => {
  directory = mkdtempSync(path.join(tmpdir(), 'cbt-managed-measurements-'));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing fixture server');
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve())),
  );
  rmSync(directory, { recursive: true, force: true });
});

describe.each(browsers)('Managed browser measurements: %s', browser => {
  test('executes capture controls and private typed metrics with native integrity evidence', async () => {
    const options = parseLocalOptions({
      url: `${origin}/controls`,
      browser,
      device: 'Desktop Chrome',
      width: 1000,
      headers: { 'Accept-Language': 'en-GB' },
      cookies: { name: 'fixture', value: 'private-cookie' },
      frameRate: 2,
      debug: true,
      parameters: {
        count: { type: 'number', value: 0 },
        label: { type: 'string', value: 'value; return process.env' },
      },
      managedContext: { testId: id, run: 3 },
      agentExtra: 'CBT/%TESTID%/%RUN%/%CACHED%/%VERSION%',
      customMetrics: [
        definition('zero', 'return parameters.count;'),
        definition('false_value', 'return false;', 'boolean'),
        definition('null_value', 'return null;', 'json'),
        definition('bound_data', 'return parameters.label;', 'string'),
        { ...definition('timing', 'fixture-ready'), kind: 'user-timing' },
        { ...definition('page_value', 'measurement'), kind: 'page-value' },
      ],
    });
    const result = await launchTest({
      ...options,
      resultsDir: directory,
      headless: true,
    });
    if (!result.success) throw new Error(result.error);
    const config = read(result.resultsPath, 'config.json');
    expect((config.browserConfig as { viewport: unknown }).viewport).toEqual({
      width: 1000,
      height: 720,
    });
    const metrics = read(result.resultsPath, 'custom-metrics.json');
    const values = metrics.results as {
      id: string;
      status: string;
      value?: unknown;
    }[];
    expect(values.map(value => value.status)).toEqual([
      'success',
      'success',
      'null',
      'success',
      'success',
      'success',
    ]);
    expect(values.slice(0, 4).map(value => value.value)).toEqual([
      0,
      false,
      null,
      'value; return process.env',
    ]);
    expect(
      read(result.resultsPath, 'metrics.json').navigationTiming,
    ).toBeTruthy();
    const manifest = read(
      result.resultsPath,
      'result.json',
    ) as unknown as ResultManifest;
    const bytes = readFileSync(
      path.join(result.resultsPath, 'custom-metrics.json'),
    );
    expect(manifest.artifacts['custom-metrics.json'].sha256).toBe(
      createHash('sha256').update(bytes).digest('hex'),
    );
    const request = received.findLast(request => request.path === '/controls');
    expect(request?.language).toBe('en-GB');
    expect(request?.cookie).toContain('fixture=private-cookie');
    expect(request?.ua).toContain(`CBT/${id}/3/0/${getPackageVersion()}`);
    const redacted = JSON.stringify(redactLocalConfig(config));
    expect(redacted).not.toContain('private-cookie');
    expect(redacted).not.toContain('value; return process.env');
  }, 120_000);

  test('blocks literal URL substrings without treating them as regular expressions', async () => {
    received.length = 0;
    const options = parseLocalOptions({
      url: `${origin}/blocking-control`,
      browser,
      managedContext: { testId: id, run: 1 },
      block: ['/pixel.gif?tag=(one)'],
    });
    const result = await launchTest({
      ...options,
      resultsDir: directory,
      headless: true,
    });
    if (!result.success) throw new Error(result.error);
    expect(
      received.some(request => request.path === '/pixel.gif?tag=(one)'),
    ).toBe(false);
    expect(
      received.some(request => request.path === '/pixelXgif?tag=(one)'),
    ).toBe(true);
  }, 30000);

  test('applies managed network emulation without host traffic shaping', async context => {
    if (BrowserConfig.browserConfigs[browser].engine !== 'chromium') {
      context.skip();
      return;
    }
    const options = parseLocalOptions({
      url: `${origin}/network-profile`,
      browser,
      timeout: 10000,
      managedContext: { testId: id, run: 1 },
      connectionType: '3gslow',
    });
    const result = await launchTest({
      ...options,
      resultsDir: directory,
      headless: true,
    });
    if (!result.success) throw new Error(result.error);
    const native = read(result.resultsPath, 'metrics.json');
    const navigation = native.navigationTiming as {
      responseStart: number;
      requestStart: number;
    };
    expect(
      navigation.responseStart - navigation.requestStart,
    ).toBeGreaterThanOrEqual(150);
  }, 30000);

  test('binds execution variables and first/repeat User Agent context in measured journeys', async () => {
    received.length = 0;
    const options = parseLocalOptions({
      url: `${origin}/start`,
      browser,
      ...(BrowserConfig.browserConfigs[browser].engine === 'chromium'
        ? { connectionType: '3gslow' as const }
        : {}),
      repeatView: true,
      managedContext: { testId: id, run: 2 },
      agentExtra: 'CBT/%TESTID%/%RUN%/%CACHED%/%VERSION%',
      parameters: {
        ready: { type: 'string', value: 'main[data-ready="yes"]' },
      },
      scriptSteps: [
        { type: 'navigate', url: '%ORIGIN%/next?execution=%TEST_ID%' },
        { type: 'wait', selector: '%ready%' },
      ],
      customMetrics: [definition('title', 'return document.title;', 'string')],
    });
    const result = await launchTest({
      ...options,
      resultsDir: directory,
      headless: true,
    });
    if (!result.success) throw new Error(result.error);
    const scenario = read(
      result.resultsPath,
      'scenario.json',
    ) as unknown as ScenarioManifest;
    expect(scenario.steps).toHaveLength(6);
    if (BrowserConfig.browserConfigs[browser].engine === 'chromium')
      for (const index of [0, 3]) {
        const metric = read(
          result.resultsPath,
          `${scenario.steps[index].artifactBase}/metrics.json`,
        );
        const timing = metric.navigationTiming as {
          responseStart: number;
          requestStart: number;
        };
        expect(
          timing.responseStart - timing.requestStart,
        ).toBeGreaterThanOrEqual(150);
      }
    expect(
      received.filter(request => request.path === '/cache.css'),
    ).toHaveLength(1);
    for (const index of [2, 5]) {
      const metrics = read(
        result.resultsPath,
        `${scenario.steps[index].artifactBase}/custom-metrics.json`,
      );
      expect((metrics.results as { value: string }[])[0].value).toBe(
        'Managed fixture',
      );
    }
    expect(
      received.some(
        request =>
          request.path === `/next?execution=${id}` &&
          request.ua.includes(`/${id}/2/0/`),
      ),
    ).toBe(true);
    expect(
      received
        .filter(request => request.path === `/next?execution=${id}`)
        .map(request => request.ua),
    ).toEqual(expect.arrayContaining([expect.stringContaining(`/${id}/2/1/`)]));
  }, 120_000);
});

describe.each([
  ...new Set(
    browsers.map(browser => BrowserConfig.browserConfigs[browser].engine),
  ),
])('Metric watchdog: %s', engine => {
  test.each(['return new Promise(() => {});', 'while (true) {}'])(
    'bounds untrusted browser code: %s',
    async source => {
      const browser = await playwright[engine].launch({ headless: true });
      try {
        const page = await browser.newPage();
        await page.goto(`${origin}/watchdog`);
        const output = mkdtempSync(path.join(directory, 'watchdog-'));
        const started = Date.now();
        await collectCustomMetrics(
          page,
          {
            url: `${origin}/watchdog`,
            customMetrics: [definition('bounded', source)],
          },
          output,
          'view',
        );
        expect(Date.now() - started).toBeLessThan(10_000);
        expect(
          (
            read(output, 'custom-metrics.json').results as { status: string }[]
          )[0].status,
        ).toBe('timeout');
      } finally {
        await browser.close();
      }
    },
    30_000,
  );
});
