import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { launchTest } from '../src/index.js';

it.each([false, true])(
  'keeps the native capture and verified Lighthouse audit (repeat view: %s)',
  async repeatView => {
    const root = await mkdtemp(path.join(tmpdir(), 'cbt-lighthouse-'));
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(
        '<!doctype html><html lang="en"><head><title>Audit fixture</title><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main><h1>Audit fixture</h1><button>Continue</button></main></body></html>',
      );
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string')
        throw new Error('Missing test server');
      const result = await launchTest({
        url: `http://127.0.0.1:${address.port}/`,
        browser: 'chromium',
        resultsDir: root,
        headless: true,
        lighthouse: true,
        repeatView,
        timeout: 30_000,
        html: false,
        zip: false,
      });
      if (!result.success) throw new Error(result.error);
      const audit = JSON.parse(
        await readFile(
          path.join(result.resultsPath, 'lighthouse.json'),
          'utf8',
        ),
      );
      expect(audit.status).toBe('completed');
      expect(audit.report.categories.performance.score).toBeGreaterThanOrEqual(
        0,
      );
      expect(
        audit.report.categories.accessibility.score,
      ).toBeGreaterThanOrEqual(0);
      const manifest = JSON.parse(
        await readFile(path.join(result.resultsPath, 'result.json'), 'utf8'),
      );
      expect(manifest.artifacts['lighthouse.json'].sha256).toMatch(
        /^[a-f0-9]{64}$/,
      );
      expect(manifest.artifacts['pageload.har']).toBeTruthy();
      expect(
        manifest.artifacts[repeatView ? 'scenario.json' : 'metrics.json'],
      ).toBeTruthy();
      if (repeatView) {
        expect(manifest.artifacts['steps/0001/metrics.json']).toBeTruthy();
        expect(manifest.artifacts['steps/0002/metrics.json']).toBeTruthy();
      }
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
      await rm(root, { recursive: true, force: true });
    }
  },
  180_000,
);
