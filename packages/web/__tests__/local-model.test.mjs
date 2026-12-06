import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeLocalStatuses, localResult } from '../(app)/telescope/localModel.ts';

test('real local captures use only authenticated artifact routes without sample measurements', () => {
  const id = '2026_11_24_12_30_00_12345678-1234-1234-1234-123456789abc';
  const detail = {
    summary: { testId: id, url: 'http://127.0.0.1:8080/', name: 'Server test', date: '2026-11-24T12:30:00Z', browser: 'chromium', status: 'passed', hasScreenshot: true },
    config: { options: { timeout: 40000 }, browserConfig: { viewport: { width: 1366, height: 768 } } },
    artifacts: [{ path: 'metrics.json', size: 10 }, { path: 'screenshot.png', size: 100 }, { path: 'video.webm', size: 500 }],
  };
  const result = localResult(detail);
  assert.equal(result.id, id);
  assert.equal(result.sample, false);
  assert.equal(result.viewport, '1366 × 768');
  assert.equal(result.timeout, 40000);
  assert.equal(result.agent, 'This server');
  assert.equal(result.hasVideo, true);
  assert.equal(Number.isNaN(result.metrics.lcp), true);
  assert.equal(result.artifacts, undefined);
  assert.deepEqual(result.artifactSource.files, ['metrics.json', 'screenshot.png', 'video.webm']);
  assert.equal(result.artifactSource.baseUrl, `/cbt/local-api/artifacts/${id}/`);
  assert.equal(result.artifactSource.zipUrl, `/cbt/local-api/results/${id}/export`);
  assert.equal(result.screenshot, `/cbt/local-api/artifacts/${id}/screenshot.png`);
});

test('missing capture information remains unavailable without generated artifacts', () => {
  const result = localResult({ summary: { testId: 'capture', url: 'https://example.com/', date: '2026-11-24T12:30:00Z', status: 'failed', hasScreenshot: false }, config: null, artifacts: [] });
  assert.equal(result.viewport, 'Unavailable');
  assert.equal(result.screenshot, null);
  assert.equal(result.hasVideo, false);
  assert.equal(result.sample, false);
  assert.deepEqual(result.artifactSource.files, []);
});

test('only active local jobs expose cancellation', () => {
  assert.deepEqual([...activeLocalStatuses], ['queued', 'running', 'finalizing']);
  for (const terminal of ['passed', 'failed', 'cancelled', 'interrupted']) assert.equal(activeLocalStatuses.has(terminal), false);
});
