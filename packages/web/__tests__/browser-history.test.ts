import { describe, expect, it, vi } from 'vitest';
import { browserHistoryImport, libraryResult, persistSignupConsent, retainedBrowserHistory, restoreBrowserHistory, restoreSignupConsent, signupHistoryCanSync, SIGNUP_HISTORY_KEY } from '../(app)/telescope/browser-history.ts';
import { proxyHistory } from '../src/lib/server/history.ts';

const origin = 'http://127.0.0.1:5173', api = 'http://api.internal:3001';
const id = 'b1000000-0000-4000-8000-000000000001';
const result = { id, name: 'A browser run', url: 'https://example.com/', description: '', capturedAt: '2026-11-26T10:00:00Z',
  browser: 'Chrome', browserVersion: '', agent: 'Private host', viewport: '1440 × 900', network: 'Unthrottled', timeout: 30,
  source: 'agent' as const, advanced: { secret: 'private' }, sample: true, screenshot: 'https://external.invalid/image.png', hasVideo: false,
  metrics: { lcp: 1000, cls: 0, fcp: 500, ttfb: 100, load: 1500 } };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const request = (path = 'tests/import', method = 'POST', extra: Record<string, string> = {}, body = '{}') => new Request(`${origin}/cbt/library-api/${path}`, {
  method, headers: { origin, cookie: 'unrelated=private; corridora_session=fixture', 'content-type': 'application/json', 'x-telescope-history-user': id, ...extra },
  ...(method === 'POST' ? { body } : {}),
});

describe('anonymous browser history', () => {
  it('restores local runs without restoring private account or remote artifact assertions', () => {
    const saved = restoreBrowserHistory(JSON.stringify({ version: 1, results: [{ ...result, ownerUserId: 'someone-else', runtime: { image: 'private' },
      artifactSource: { baseUrl: 'https://external.invalid/', files: ['config.json'] },
      locationDetails: { name: 'Europe', geo: 'EU', provider: 'Contabo', slug: 'eu', host: 'private-host' },
      artifacts: { metrics: {}, resources: [], console: [], scenario: { screenshots: ['https://external.invalid/frame.png'] },
        screenshot: 'https://external.invalid/image.png', video: 'https://external.invalid/video.webm',
        filmstrip: [{ src: 'https://external.invalid/frame.png' }], config: { private: true } } }], jobs: [] }));
    expect(saved.results).toHaveLength(1);
    expect(saved.results[0]).toMatchObject({ id, agent: 'This browser', screenshot: null, advanced: {} });
    expect(saved.results[0]).not.toHaveProperty('ownerUserId');
    expect(saved.results[0]).not.toHaveProperty('artifactSource');
    expect(saved.results[0]).not.toHaveProperty('runtime');
    expect(saved.results[0].artifacts).toEqual({ metrics: {}, resources: [], console: [] });
    expect(saved.results[0].locationDetails).toEqual({ name: 'Europe', geo: 'EU', provider: 'Contabo', slug: 'eu' });
    expect(browserHistoryImport(saved.results[0]).locationDetails).toEqual(saved.results[0].locationDetails);
    expect(restoreBrowserHistory(null).results).toEqual([]);
  });

  it('rejects invalid and duplicate persisted identities instead of losing the saved data silently', () => {
    for (const value of [{ ...result, id: '../elsewhere' }, { ...result, url: 'javascript:alert(1)' }, { ...result, metrics: { lcp: -1 } }]) {
      expect(() => restoreBrowserHistory(JSON.stringify({ version: 1, results: [value], jobs: [] }))).toThrow();
    }
    expect(() => restoreBrowserHistory(JSON.stringify({ version: 1, results: [result, result], jobs: [] }))).toThrow();
  });

  it('requires explicit sync plus completed matching signup; ordinary login and keep choice do not sync', () => {
    const consent = restoreSignupConsent(JSON.stringify({ version: 1, email: ' New@Example.COM ', choice: 'sync', ids: [id],
      requestedAt: result.capturedAt, completed: false }))!;
    expect(consent.email).toBe('new@example.com');
    expect(signupHistoryCanSync(consent, 'new@example.com')).toBe(false);
    consent.completed = true;
    expect(signupHistoryCanSync(consent, 'other@example.com')).toBe(false);
    expect(signupHistoryCanSync(consent, 'NEW@example.com')).toBe(true);
    expect(signupHistoryCanSync({ ...consent, choice: 'keep' }, 'new@example.com')).toBe(false);
    expect(signupHistoryCanSync(null, 'new@example.com')).toBe(false);
  });

  it('uploads only inline diagnostics and never supplied artifact URLs, configuration, runtime, or identity', () => {
    const upload = browserHistoryImport({ ...result, artifacts: { metrics: { source: 'browser fixture' }, resources: [], console: [],
      config: { secret: 'private' } } as never, artifactSource: { baseUrl: 'https://external.invalid/', files: ['config.json'] } });
    expect(upload).toMatchObject({ id, sample: true, artifacts: { metrics: { source: 'browser fixture' }, resources: [], console: [] } });
    const serialized = JSON.stringify(upload);
    expect(serialized).not.toMatch(/external|private|artifactSource|config|runtime|owner|agent/);
  });

  it('invalidates an older Yes if saving the new Keep choice fails', () => {
    const old = { version: 1 as const, email: 'new@example.com', choice: 'sync' as const, ids: [id], requestedAt: result.capturedAt, completed: true };
    const data = new Map([[SIGNUP_HISTORY_KEY, JSON.stringify(old)]]);
    const storage = { setItem() { throw new Error('Quota exceeded'); }, removeItem(key: string) { data.delete(key); } };
    expect(persistSignupConsent(storage, { ...old, choice: 'keep' })).toBe(false);
    expect(restoreSignupConsent(data.get(SIGNUP_HISTORY_KEY) ?? null)).toBeNull();
  });

  it('keeps new-tab and in-memory-only runs when removing only verified upload IDs', () => {
    const otherTab = { ...result, id: 'b1000000-0000-4000-8000-000000000002' };
    const memoryOnly = { ...result, id: 'b1000000-0000-4000-8000-000000000003' };
    const next = retainedBrowserHistory({ version: 1, results: [result, otherTab], jobs: [] }, [result, memoryOnly], new Set([id]));
    expect(next.results.map(item => item.id)).toEqual([otherTab.id, memoryOnly.id]);
  });

  it('rewrites only this result’s private API artifacts and rejects an external artifact source', () => {
    const baseUrl = `/web/api/v1/cbt/tests/${id}/artifacts/`;
    const mapped = libraryResult({ ...result, screenshot: baseUrl + 'screenshot.png', artifactSource: { baseUrl, files: ['metrics.json', 'screenshot.png'] } });
    expect(mapped.screenshot).toBe(`/cbt/library-api/tests/${id}/artifacts/screenshot.png`);
    expect(() => libraryResult({ ...result, artifactSource: { baseUrl: 'https://external.invalid/', files: [] } })).toThrow();
  });

  it('uses versioned account measurements while preserving zero and explicit missing values', () => {
    const summary = { version: 1, provenance: 'browser-import', scope: 'navigation', availability: 'partial',
      metrics: { lcp: null, cls: 0, fcp: 500, ttfb: null, load: 1500, domContentLoaded: null, inp: null, tbt: null,
        speedIndex: null, actionDuration: null, documentStatus: null, requestCount: 0, networkFailureCount: null,
        http4xxCount: null, http5xxCount: null, documentTransferBytes: null, transferBytes: null, transferSizeCount: null },
      definitions: { cls: 'imported-unspecified', ttfb: 'imported-unspecified', load: 'imported-unspecified', transferBytes: 'har-observed-transfer' },
    };
    const response = { ...result, sample: false, artifactSource: { baseUrl: `/web/api/v1/cbt/tests/${id}/artifacts/`, files: [] } };
    const mapped = libraryResult({ ...response, summary: { ...summary, ownerUserId: 'someone-else' } });
    expect(mapped.summary).toEqual(summary);
    expect(mapped.metrics.cls).toBe(0);
    expect(mapped.metrics.lcp).toBeNaN();
    expect(libraryResult({ ...response, summary: { ...summary, version: 2 } })).toMatchObject({ metrics: result.metrics, summary: undefined });
  });
});

describe('authenticated browser history proxy', () => {
  it('requires a real session, same-origin JSON and a non-demo account before import', async () => {
    const perform = vi.fn<typeof fetch>();
    expect((await proxyHistory(request(), 'tests/import', api, null, false, perform)).status).toBe(401);
    expect((await proxyHistory(request(), 'tests/import', api, id, true, perform)).status).toBe(403);
    expect((await proxyHistory(request('tests/import', 'POST', { origin: 'https://external.invalid' }), 'tests/import', api, id, false, perform)).status).toBe(403);
    expect((await proxyHistory(request('tests/import', 'POST', { 'x-telescope-history-user': 'changed-user' }), 'tests/import', api, id, false, perform)).status).toBe(409);
    expect((await proxyHistory(request('tests/import', 'POST', { 'content-type': 'text/plain' }), 'tests/import', api, id, false, perform)).status).toBe(415);
    expect(perform).not.toHaveBeenCalled();
  });

  it('enforces fixed paths and the body limit before contacting the API', async () => {
    const perform = vi.fn<typeof fetch>();
    expect((await proxyHistory(request('../auth/me', 'GET'), '../auth/me', api, id, false, perform)).status).toBe(404);
    expect((await proxyHistory(request('tests/import?owner=other'), 'tests/import', api, id, false, perform)).status).toBe(400);
    expect((await proxyHistory(request('tests/import', 'POST', {}, 'x'.repeat(4 * 1024 * 1024 + 1)), 'tests/import', api, id, false, perform)).status).toBe(413);
    expect(perform).not.toHaveBeenCalled();
  });

  it('forwards only the shared session to the fixed import API and prevents redirects', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(json({ verified: true, imported: [] }));
    const response = await proxyHistory(request(), 'tests/import', api, id, false, perform);
    expect(response.status).toBe(200);
    const [url, init] = perform.mock.calls[0];
    expect(String(url)).toBe(api + '/web/api/v1/cbt/tests/import');
    expect(new Headers(init?.headers).get('cookie')).toBe('corridora_session=fixture');
    expect(new Headers(init?.headers).get('origin')).toBe(api);
    expect(init?.redirect).toBe('manual');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    perform.mockResolvedValue(new Response(null, { status: 302, headers: { location: 'https://external.invalid/' } }));
    expect((await proxyHistory(request(), 'tests/import', api, id, false, perform)).status).toBe(502);
  });
});
