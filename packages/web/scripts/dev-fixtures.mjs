import { createServer } from 'node:https';
import { devices } from 'playwright';

export const DEVELOPMENT_SESSION = 'cbt-local-development';
export const DEVELOPMENT_USER = '00000000-0000-4000-8000-000000000001';
export const DEVELOPMENT_SUBMISSION_ERROR = 'Local development uses fixture data. Browser tests are not executed or submitted to production.';
const profiles = Object.entries(devices).map(([name, device]) => ({
  name, browser: { chromium: 'chrome', firefox: 'firefox', webkit: 'safari' }[device.defaultBrowserType],
  width: device.viewport.width, height: device.viewport.height, isMobile: device.isMobile,
}));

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
  if (['tests', 'pending-tests', 'run-history'].some(name => path === `/web/api/v1/cbt/${name}`))
    return json({ userId: DEVELOPMENT_USER, runs: [], total: 0, limit: 20, offset: 0, hasMore: false });
  if (request.method === 'POST' && /^\/web\/api\/v1\/cbt\/(runs|batches)(?:\/|$)/.test(path))
    return json({ error: DEVELOPMENT_SUBMISSION_ERROR }, 501);
  return json({ error: 'This operation is not available in the local development fixture.' }, 404);
}

export function createDevelopmentApi(credentials) {
  return createServer(credentials, developmentApi);
}
