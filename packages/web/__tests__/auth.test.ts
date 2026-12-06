import { describe, expect, it, vi } from 'vitest';
import { isProtectedTelescopePath, safeTelescopeRedirect, telescopeAuthHref, telescopeEmailCallbackHref } from '../src/lib/auth.ts';
import { proxyAuth, resolveSession } from '../src/lib/server/auth.ts';

const apiBase = 'http://api.internal:3001';
const source = 'http://127.0.0.1:5173';
const authRequest = (operation: string, body: Record<string, unknown>, headers: Record<string, string> = {}) => new Request(`${source}/cbt/auth-api/${operation}`, {
  method: 'POST', headers: { origin: source, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const jsonResponse = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', ...headers },
});

describe('Telescope account destinations', () => {
  it('keeps report URLs and filters while rejecting external and account loops', () => {
    const report = '/cbt/results/sample?tab=waterfall#requests';
    expect(safeTelescopeRedirect(report)).toBe(report);
    expect(telescopeAuthHref('login', report)).toBe(`/cbt/login?redirect=${encodeURIComponent(report)}`);
    for (const value of ['https://evil.test/', '//evil.test/', '/cbt/../login', '/cbt/login', '/cbt/%6cogin', '/cbt/%256cogin', '/cbt/results%5cfoo', '/cbt/%zz', '/settings']) {
      expect(safeTelescopeRedirect(value)).toBe('/cbt');
    }
  });

  it('protects account pages while browser-local results remain available anonymously', () => {
    for (const path of ['/cbt/profile', '/cbt/profile/avatar', '/cbt/profile/__data.json', '/cbt/%70rofile', '/cbt/keys', '/cbt/keys/__data.json', '/cbt/%6beys']) {
      expect(isProtectedTelescopePath(path)).toBe(true);
    }
    for (const path of ['/cbt', '/cbt/run', '/cbt/upload', '/cbt/login', '/cbt/results', '/cbt/results/report', '/cbt/results/__data.json', '/cbt/results/report/__data.json', '/cbt/%72esults', '/cbt/results%2freport', '/cbt/results-other', '/cbt/profile-other', '/cbt/keys-other', '/cbt/%zz']) {
      expect(isProtectedTelescopePath(path)).toBe(false);
    }
  });

  it('preserves emailed activation tokens and the saved Telescope destination', () => {
    const callback = telescopeEmailCallbackHref('accept-invite', new URL(`${source}/accept-invite?token=secret`), '/cbt/results?browser=chrome');
    const url = new URL(callback, source);
    expect(url.pathname).toBe('/cbt/accept-invite');
    expect(url.searchParams.get('token')).toBe('secret');
    expect(url.searchParams.get('redirect')).toBe('/cbt/results?browser=chrome');
    const unsafe = new URL(telescopeEmailCallbackHref('verify', new URL(`${source}/verify?token=secret&redirect=https://evil.test`)), source);
    expect(unsafe.searchParams.get('redirect')).toBe('/cbt');
  });
});

describe('shared Corridora session validation', () => {
  it('treats signed-out visits as anonymous without calling the API', async () => {
    const perform = vi.fn<typeof fetch>();
    expect(await resolveSession(new Request(`${source}/cbt`), undefined, apiBase, perform)).toEqual({ session: null, sessionError: '', expired: false });
    expect(perform).not.toHaveBeenCalled();
  });

  it('validates the cookie with Corridora and exposes only public profile fields', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ user: { id: 'user-id', username: 'alice', email: 'alice@example.com', full_name: 'Alice Example', has_avatar: true, password_hash: 'never-expose' }, selected_tenant_id: 'tenant-id' }));
    const dashboard = 'https://app.corridora.ai';
    const request = new Request(`${dashboard}/cbt/locations/us-central/run`, {
      headers: { cookie: 'unrelated=private', 'cf-connecting-ip': '192.0.2.10' },
    });
    const state = await resolveSession(request, 'signed-session', apiBase, perform);
    expect(state.session?.user).toEqual({ id: 'user-id', username: 'alice', email: 'alice@example.com', full_name: 'Alice Example', has_avatar: true, is_system_admin: false });
    expect(state.session?.tenants).toEqual([]);
    expect(state.session?.selected_tenant_id).toBeNull();
    expect(state.session?.selected_tenant).toBeNull();
    expect(state.session?.preferences.timezone).toBe('UTC');
    expect(state.session?.demo_mode).toBe(false);
    expect(JSON.stringify(state.session)).not.toContain('never-expose');
    const [url, init] = perform.mock.calls[0];
    expect(String(url)).toBe(`${apiBase}/web/api/v1/auth/me`);
    const headers = new Headers(init?.headers);
    expect(headers.get('cookie')).toBe('corridora_session=signed-session');
    expect(headers.get('origin')).toBe(dashboard);
    expect(headers.get('x-forwarded-host')).toBe('app.corridora.ai');
    expect(headers.has('cf-connecting-ip')).toBe(false);
    expect(init?.credentials).toBe('omit');
    expect(init?.redirect).toBe('manual');
  });

  it('projects verified membership and preferences without copying private session fields', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      user: { id: 'user-id', username: 'alice', is_system_admin: true, password_hash: 'private-password-hash' },
      selected_tenant_id: 'tenant-id', selected_tenant: { id: 'other-tenant', name: 'Forged selected record', credentials: 'private-selected-value' },
      tenants: [
        { id: 'tenant-id', slug: 'team', name: 'Team', role: 'tenant_admin', is_member: true, api_key: 'private-tenant-key' },
        { id: 'invalid-role', slug: 'bad', name: 'Bad', role: 'root' },
        { id: 'invalid-tenant', slug: 'bad', name: 'Bad', role: true },
        { id: 'tenant-id', slug: 'duplicate', name: 'Duplicate', role: 'system_admin' },
      ],
      preferences: { page_size: 25, timezone: 'Europe/Rome', row_click_mode: 'invalid', default_lookback: '3h', token: 'private-preference-token' },
      demo_mode: true, can_edit_blog: false,
      subscription: { banner: 'Plan requires attention', status: 'past_due', secret: 'private-subscription-value' },
      session_secret: 'private-session-value',
    }));
    const state = await resolveSession(new Request(source), 'signed-session', apiBase, perform);
    expect(state.session?.tenants).toEqual([{ id: 'tenant-id', slug: 'team', name: 'Team', role: 'tenant_admin', is_member: true }]);
    expect(state.session?.selected_tenant).toEqual(state.session?.tenants[0]);
    expect(state.session?.selected_tenant_id).toBe('tenant-id');
    expect(state.session?.preferences).toMatchObject({ page_size: 25, timezone: 'Europe/Rome', row_click_mode: 'expand', default_lookback: '3h' });
    expect(state.session?.demo_mode).toBe(true);
    expect(state.session?.user.is_system_admin).toBe(true);
    expect(state.session?.subscription).toEqual({ banner: 'Plan requires attention', status: 'past_due' });
    expect(JSON.stringify(state.session)).not.toMatch(/private-|credentials|session_secret|api_key/);
  });

  it('does not turn malformed privilege flags or an unmatched tenant into account access', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      user: { id: 'user-id', username: 'alice', is_system_admin: 'true' },
      selected_tenant_id: 'outside', selected_tenant: { id: 'outside', slug: 'outside', name: 'Outside', role: 'tenant_admin' },
      tenants: [{ id: 'tenant-id', slug: 'team', name: 'Team', role: 'member' }], demo_mode: 'true',
    }));
    const state = await resolveSession(new Request(source), 'signed-session', apiBase, perform);
    expect(state.session?.user.is_system_admin).toBe(false);
    expect(state.session?.selected_tenant).toBeNull();
    expect(state.session?.selected_tenant_id).toBeNull();
    expect(state.session?.demo_mode).toBe(false);
  });

  it('rejects expired, invalid and unavailable sessions', async () => {
    const expired = await resolveSession(new Request(source), 'expired', apiBase, vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 401)));
    expect(expired).toEqual({ session: null, sessionError: '', expired: true });
    for (const response of [jsonResponse({ user: { username: 'alice' } }), jsonResponse({}, 503)]) {
      const state = await resolveSession(new Request(source), 'invalid', apiBase, vi.fn<typeof fetch>().mockResolvedValue(response));
      expect(state.session).toBeNull();
      expect(state.sessionError).toContain('could not be checked');
    }
  });
});

describe('Corridora authentication proxy', () => {
  it('uses shared credentials and forwards only the Corridora session cookie', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ ok: true }, 200, { 'set-cookie': 'corridora_session=new-signed; Path=/; Domain=.corridora.ai; HttpOnly; Secure; SameSite=Lax' }));
    const response = await proxyAuth(authRequest('login', { username: 'alice', password: 'secret-password' }, { cookie: 'unrelated=private; corridora_session=old-signed' }), 'login', apiBase, perform);
    const [url, init] = perform.mock.calls[0];
    expect(String(url)).toBe(`${apiBase}/web/api/v1/auth/login`);
    expect(JSON.parse(String(init?.body))).toEqual({ username: 'alice', password: 'secret-password' });
    expect(new Headers(init?.headers).get('cookie')).toBe('corridora_session=old-signed');
    expect(response.headers.getSetCookie()).toEqual(['corridora_session=new-signed; Path=/; HttpOnly; SameSite=Lax']);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('keeps production Secure cookies and filters unrelated upstream cookies', async () => {
    const headers = new Headers({ 'content-type': 'application/json' });
    headers.append('set-cookie', 'corridora_session=signed; Path=/; Secure; HttpOnly');
    headers.append('set-cookie', 'unrelated=secret; Path=/');
    const request = new Request('https://telescope.example.com/cbt/auth-api/login', { method: 'POST', headers: { origin: 'https://telescope.example.com', 'content-type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'password' }) });
    const response = await proxyAuth(request, 'login', apiBase, vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { headers })));
    expect(response.headers.getSetCookie()).toEqual(['corridora_session=signed; Path=/; Secure; HttpOnly']);
  });

  it('uses the existing organization signup and invitation activation operations', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ accepted: true, verification_required: true }));
    const signup = { organization_name: 'Example team', email: 'alice@example.com', turnstile_token: 'challenge' };
    expect((await proxyAuth(authRequest('preview-signup', signup), 'preview-signup', apiBase, perform)).ok).toBe(true);
    expect(String(perform.mock.calls[0][0])).toBe(`${apiBase}/web/api/v1/auth/preview-signup`);
    expect(JSON.parse(String(perform.mock.calls[0][1]?.body))).toEqual(signup);
    perform.mockResolvedValue(jsonResponse({ email: 'alice@example.com', expired: false }));
    await proxyAuth(authRequest('invite', { token: 'email-token' }), 'invite', apiBase, perform);
    expect(String(perform.mock.calls[1][0])).toBe(`${apiBase}/web/api/v1/auth/invite?token=email-token`);
    expect(perform.mock.calls[1][1]?.method).toBe('GET');
  });

  it('rejects cross-origin, unsupported, oversized and invalid operations before contacting Corridora', async () => {
    const perform = vi.fn<typeof fetch>();
    expect((await proxyAuth(authRequest('login', { username: 'alice', password: 'password' }, { origin: 'https://evil.test' }), 'login', apiBase, perform)).status).toBe(403);
    expect((await proxyAuth(authRequest('delete-user', {}), 'delete-user', apiBase, perform)).status).toBe(404);
    expect((await proxyAuth(authRequest('login', { username: 'alice', password: 'password', admin: true }), 'login', apiBase, perform)).status).toBe(400);
    expect((await proxyAuth(authRequest('login', { username: 'alice', password: 'x'.repeat(17_000) }), 'login', apiBase, perform)).status).toBe(413);
    expect((await proxyAuth(authRequest('accept-invite', { token: 'token', password: 'short' }), 'accept-invite', apiBase, perform)).status).toBe(400);
    expect(perform).not.toHaveBeenCalled();
  });

  it('returns service failures and preserves rate limit retry guidance', async () => {
    const request = () => authRequest('login', { username: 'alice', password: 'password' });
    const rateLimited = await proxyAuth(request(), 'login', apiBase, vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ error: 'rate_limited' }, 429, { 'retry-after': '60' })));
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers.get('retry-after')).toBe('60');
    const unavailable = await proxyAuth(request(), 'login', apiBase, vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
    expect(unavailable.status).toBe(503);
    const invalid = await proxyAuth(request(), 'login', apiBase, vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>error</html>')));
    expect(invalid.status).toBe(502);
  });
});
