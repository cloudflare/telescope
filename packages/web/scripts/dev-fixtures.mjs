import { createServer } from 'node:https';
import { devices } from 'playwright';

export const DEVELOPMENT_SESSION = 'cbt-local-development';
export const DEVELOPMENT_USER = '00000000-0000-4000-8000-000000000001';
export const DEVELOPMENT_SUBMISSION_ERROR = 'Local development uses fixture data. Browser tests are not executed or submitted to production.';
const profiles = Object.entries(devices).map(([name, device]) => ({
  name, browser: { chromium: 'chrome', firefox: 'firefox', webkit: 'safari' }[device.defaultBrowserType],
  width: device.viewport.width, height: device.viewport.height, isMobile: device.isMobile,
}));
const sharedReports = new Set();
export const DEVELOPMENT_JOURNEY = '2026_12_08_12_00_00_00000000-0000-4000-8000-000000000902';
export const DEVELOPMENT_REPORT = '2026_12_08_12_00_00_00000000-0000-4000-8000-000000000901';

/** Local data for the production page components; never relays to a live service. */
export function developmentApi(request, response) {
  const path = new URL(request.url, 'https://localhost').pathname;
  const json = (body, status = 200) => {
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(JSON.stringify(body));
  };
  if (path === '/health') return json({ status: 'ready', optionsVersion: 1, devices: profiles });
  if (path === '/web/api/v1/auth/me') {
    if (!request.headers.cookie?.includes(`corridora_session=${DEVELOPMENT_SESSION}`))
      return json({ error: 'Sign in to continue.' }, 401);
    return json({
      user: { id: DEVELOPMENT_USER, username: 'local-developer', full_name: 'Local developer',
        email: 'developer@example.test', is_system_admin: true },
      tenants: [], selected_tenant_id: null, selected_tenant: null,
      preferences: {}, demo_mode: request.headers.cookie.includes(`${DEVELOPMENT_SESSION}-demo`),
    });
  }
  if (path === '/web/api/v1/cbt/locations')
    return json({ locations: [{ slug: 'local', access: 'account', queueLength: 0 }] });
  if (path === '/web/api/v1/cbt/quota') {
    const now = new Date();
    return json({ quota: {
      daily: { limit: '100', used: 0, resetsAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString() },
      monthly: { limit: '1000', used: 0, resetsAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString() },
    } });
  }
  if (process.env.CBT_DEV_HISTORY_FIXTURES === 'true') {
    const journeyPath = `/web/api/v1/cbt/tests/${DEVELOPMENT_JOURNEY}`;
    const steps = ['First view', 'Repeat view'].map((name, index) => ({
      id: `000${index + 1}`, order: index, name, kind: 'navigation', status: 'passed',
      artifactBase: `steps/000${index + 1}`, metricScope: 'navigation', startOffsetMs: index * 3000, durationMs: 2000,
      startingUrl: `https://example.test/${index ? 'repeat' : 'first'}`, endingUrl: `https://example.test/${index ? 'repeat' : 'first'}`,
    }));
    const metrics = { lcp: 1250, cls: 0, fcp: 850, ttfb: 150, load: 1600 };
    const summaryFor = bytes => ({ version: 1, provenance: 'native', scope: 'navigation', availability: 'partial', metrics,
      definitions: { cls: 'session-window', ttfb: 'navigation-to-response-start', load: 'navigation-to-load-end', transferBytes: 'har-observed-transfer' },
      insights: { carbon: { status: 'ready', gramsCO2e: bytes / 10000, transferBytes: bytes, knownRequests: 1, totalRequests: 1,
        model: 'swd-v4', library: '@tgwf/co2@0.19.0', assumptions: 'global-average-grid; green-hosting-unverified; observed-transfer' } } });
    const files = ['scenario.json', 'pageload.har', ...steps.flatMap(step => [`${step.artifactBase}/metrics.json`, `${step.artifactBase}/pageload.har`])];
    if (path === journeyPath) return json({ userId: DEVELOPMENT_USER, result: {
      id: DEVELOPMENT_JOURNEY, name: 'Local repeat view review', description: '', url: 'https://example.test/first',
      capturedAt: '2026-12-08T12:00:00Z', browser: 'chromium', browserVersion: '142', agent: 'Local development',
      viewport: '1440 × 900', network: 'Unthrottled', timeout: 30000, advanced: {}, source: 'agent',
      screenshot: null, hasVideo: false, sample: false, metrics, traceId: null, visibilityRevision: 0,
      summary: summaryFor(999), stepSummaries: { '0001': summaryFor(111), '0002': summaryFor(222) },
      artifactSource: { baseUrl: journeyPath + '/artifacts/', files },
    } });
    const filename = path.startsWith(journeyPath + '/artifacts/') ? path.slice((journeyPath + '/artifacts/').length) : null;
    if (files.includes(filename)) {
      if (filename === 'scenario.json') return json({ schemaVersion: 1, name: 'First and repeat views', status: 'passed',
        startedAt: '2026-12-08T12:00:00Z', durationMs: 6000, steps });
      if (filename.endsWith('.har')) return json({ log: { version: '1.2', creator: { name: 'Local fixture', version: '1' }, browser: { name: 'Chromium', version: '142' }, entries: [], pages: [] } });
      return json({});
    }
    const reportPath = `/web/api/v1/cbt/tests/${DEVELOPMENT_REPORT}`;
    const publicPath = `/web/api/v1/cbt/public/tests/${DEVELOPMENT_REPORT}`;
    if (path === reportPath + '/visibility' && request.method === 'PATCH') {
      let body = '';
      request.on('data', chunk => { body += chunk; });
      request.on('end', () => {
        const input = JSON.parse(body);
        if (input.publicResult !== true || input.visibilityRevision !== 0)
          return json({ message: 'Sharing changed. Refresh this report.' }, 409);
        sharedReports.add(DEVELOPMENT_REPORT);
        json({ testId: DEVELOPMENT_REPORT, isPublic: true, visibilityRevision: 1 });
      });
      return;
    }
    if (path === reportPath || path === publicPath) {
      if (path === publicPath && !sharedReports.has(DEVELOPMENT_REPORT)) return json({ error: 'not_found' }, 404);
      const metrics = { lcp: 1250, cls: 0, fcp: 850, ttfb: 150, load: 1600 };
      return json({ userId: DEVELOPMENT_USER, result: {
        id: DEVELOPMENT_REPORT, name: 'Local sharing review', description: '', url: 'https://example.test/',
        capturedAt: '2026-12-08T12:00:00Z', browser: 'chromium', browserVersion: '142', agent: 'Local development',
        viewport: '1440 × 900', network: 'Unthrottled', timeout: 30000, advanced: {}, source: 'agent',
        screenshot: null, hasVideo: false, sample: false, metrics, traceId: null,
        isPublic: sharedReports.has(DEVELOPMENT_REPORT), visibilityRevision: sharedReports.has(DEVELOPMENT_REPORT) ? 1 : 0,
        summary: { version: 1, provenance: 'native', scope: 'navigation', availability: 'partial', metrics,
          definitions: { cls: 'session-window', ttfb: 'navigation-to-response-start', load: 'navigation-to-load-end', transferBytes: 'har-observed-transfer' } },
        artifactSource: { baseUrl: path + '/artifacts/', files: [] },
      } });
    }
  }
  if (['tests', 'pending-tests', 'run-history'].some(name => path === `/web/api/v1/cbt/${name}`)) {
    let runs = [];
    if (process.env.CBT_DEV_HISTORY_FIXTURES === 'true') {
      const kind = path.split('/').at(-1);
      runs = Array.from({ length: 31 }, (_, index) => {
        const uuid = `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
        const capturedAt = new Date(Date.now() - 120_000 - (index + 1) * 1000).toISOString();
        return {
          id: kind === 'tests' ? `${capturedAt.slice(0, 10).replaceAll('-', '_')}_12_00_00_${uuid}` : uuid,
          name: 'Name-only needle', url: `https://${index < 26 ? 'target' : 'another'}.example/case/${index + 1}`,
          browser: index % 2 ? 'chrome' : 'chromium', location: 'Local development', locationSlug: 'local',
          createdAt: capturedAt, capturedAt, finishedAt: capturedAt, runNumber: null,
          status: kind === 'tests' ? 'completed' : kind === 'run-history' ? index === 30 ? 'cancelled' : 'failed' : 'scheduled',
          cancelRequested: false, sample: true,
        };
      });
      const params = new URL(request.url, 'https://localhost').searchParams;
      runs = runs.filter(run => (!params.get('url') || run.url.toLowerCase().includes(params.get('url').toLowerCase()))
        && (!params.get('browser') || run.browser === params.get('browser'))
        && (!params.get('status') || run.status === params.get('status'))
        && (!params.get('from') || Date.parse(run.createdAt) >= Date.parse(params.get('from')))
        && (!params.get('to') || Date.parse(run.createdAt) < Date.parse(params.get('to'))));
    }
    const params = new URL(request.url, 'https://localhost').searchParams;
    const limit = Number(params.get('limit')) || 25, offset = Number(params.get('offset')) || 0;
    return json({ userId: DEVELOPMENT_USER, runs: runs.slice(offset, offset + limit), total: runs.length,
      limit, offset, hasMore: offset + limit < runs.length });
  }
  if (request.method === 'POST' && /^\/web\/api\/v1\/cbt\/(runs|batches)(?:\/|$)/.test(path))
    return json({ error: DEVELOPMENT_SUBMISSION_ERROR }, 501);
  return json({ error: 'This operation is not available in the local development fixture.' }, 404);
}

export function createDevelopmentApi(credentials) {
  return createServer(credentials, developmentApi);
}
