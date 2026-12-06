import { describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
import { normalizeUserPreferences } from '../src/lib/contracts/contracts/user-preferences.ts';
import { accountApiResponse, loadApiKeys, loadProfile, profileActions, apiKeyActions, profileAvatar } from '../src/lib/server/account.ts';

vi.mock('$env/dynamic/private', () => ({ env: { CORRIDORA_API_URL: 'http://api.example.test:3001' } }));

const origin = 'http://127.0.0.1:5173';
const userId = 'b1000000-0000-4000-8000-000000000001';
const tenantId = 'a1000000-0000-4000-8000-000000000001';
const keyId = 'd1000000-0000-4000-8000-000000000001';
const stamp = '2026-11-01T10:00:00Z';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const personal = { id: keyId, label: 'Personal key', status: 'active', created_at: stamp };
const organizationKey = { id: keyId, name: 'Telescope automation', status: 'active', type: 'Organization', role: 'view', created_at: stamp, owner_username: null };
function event(path: string, options: { form?: Record<string, string>; role?: 'member' | 'tenant_admin'; demo?: boolean; loggedIn?: boolean; headers?: Record<string, string>; perform?: typeof fetch } = {}): RequestEvent {
  const tenant = { id: tenantId, name: 'Example', slug: 'example', role: options.role ?? 'tenant_admin', is_member: true };
  const form = options.form ? new FormData() : undefined;
  if (form) for (const [key, value] of Object.entries(options.form!)) form.set(key, value);
  const url = new URL(path, origin);
  return { url, request: new Request(url, { method: form ? 'POST' : 'GET', ...(form ? { body: form, headers: { origin, ...options.headers } } : {}) }),
    cookies: { get: (name: string) => name === 'corridora_session' ? 'verified-session' : undefined },
    locals: { session: options.loggedIn === false ? null : { user: { id: userId, username: 'alice', full_name: 'Alice', has_avatar: true, is_system_admin: false },
      tenants: [tenant], selected_tenant_id: tenantId, selected_tenant: tenant, preferences: normalizeUserPreferences(), demo_mode: options.demo === true } },
    fetch: options.perform ?? vi.fn<typeof fetch>().mockResolvedValue(json({})),
  } as unknown as RequestEvent;
}

describe('Telescope shared account pages', () => {
  it('loads profile metadata without returning stored or unexpected key secrets', async () => {
    const perform = vi.fn<typeof fetch>().mockImplementation(async target => String(target).endsWith('/user/api-key')
      ? json({ api_key: { ...personal, token: 'never-return-on-read', environment: 'private' } })
      : json({ overage_notify_email: true, overage_notify_pct: 80, secret: 'private' }));
    const data = await loadProfile(event('/cbt/profile', { perform }));
    expect(data.key).toEqual(personal);
    expect(data.notifications).toEqual({ overage_notify_email: true, overage_notify_pct: 80 });
    expect(JSON.stringify(data)).not.toContain('never-return-on-read');
    expect(perform.mock.calls.every(([target, init]) => String(target).startsWith('http://api.example.test:3001/web/api/v1/')
      && new Headers(init?.headers).get('cookie') === 'corridora_session=verified-session' && init?.credentials === 'omit')).toBe(true);
  });

  it('retains the established identity and sends only supported profile fields', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(json({ user: { id: userId, full_name: 'Updated', has_avatar: false, password_hash: 'private', is_system_admin: true } }));
    const result = await profileActions.profile(event('/cbt/profile', { form: { full_name: 'Updated', is_system_admin: 'true', email: 'other@example.test' }, perform }));
    expect(result).toMatchObject({ section: 'profile', user: { id: userId, full_name: 'Updated', is_system_admin: false } });
    expect(JSON.parse(String(perform.mock.calls[0][1]?.body))).toEqual({ full_name: 'Updated' });
    expect(JSON.stringify(result)).not.toContain('password_hash');
  });

  it('redirects anonymous requests locally and blocks cross-origin or demo writes before API access', async () => {
    const perform = vi.fn<typeof fetch>();
    await expect(loadProfile(event('/cbt/profile', { loggedIn: false, perform }))).rejects.toMatchObject({ status: 303, location: expect.stringContaining('/cbt/login?redirect=') });
    await expect(profileActions.profile(event('/cbt/profile', { form: { full_name: 'Updated' }, headers: { origin: 'https://evil.test' }, perform }))).rejects.toMatchObject({ status: 403 });
    await expect(profileActions.createKey(event('/cbt/profile', { form: { label: 'Key' }, demo: true, perform }))).rejects.toMatchObject({ status: 403 });
    expect(perform).not.toHaveBeenCalled();
  });

  it('returns one-time personal secrets only after create or confirmed roll', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(json({ api_key: { ...personal, extra_secret: 'not-retained' }, token: 'one-time-fixture' }));
    const created = await profileActions.createKey(event('/cbt/profile', { form: { label: 'Personal key' }, perform }));
    expect(created).toMatchObject({ section: 'key', key: personal, token: 'one-time-fixture' });
    expect(JSON.stringify(created)).not.toContain('not-retained');
    const rolled = await profileActions.rollKey(event('/cbt/profile', { form: { confirm: 'no' }, perform }));
    expect(rolled).toMatchObject({ status: 400, data: { section: 'key', error: 'Confirm rolling this key.' } });
    expect(perform).toHaveBeenCalledTimes(1);
  });

  it('loads only API-key metadata and preserves organization-admin inventory permissions', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(json({ keys: [{ ...organizationKey, token: 'private' }] }));
    const member = await loadApiKeys(event('/cbt/keys', { role: 'member', perform }));
    expect(member.resource.status).toBe('forbidden'); expect(member.canEdit).toBe(false); expect(perform).not.toHaveBeenCalled();
    const admin = await loadApiKeys(event('/cbt/keys?type=rum', { perform }));
    expect(admin.kind).toBe('api'); expect(admin.resource.data?.rows).toEqual([organizationKey]);
    expect(String(perform.mock.calls[0][0])).toMatch(/\/platform\/api-keys$/);
    expect(JSON.stringify(admin)).not.toContain('private');
  });

  it('rejects forged organization scope before key reads/writes and preserves shared confirmations', async () => {
    const perform = vi.fn<typeof fetch>();
    const invalid = await apiKeyActions.create(event('/cbt/keys', { form: { organization_id: 'a1000000-0000-4000-8000-000000000002', name: 'Automation', role: 'view' }, perform }));
    expect(invalid).toMatchObject({ status: 400, data: { kind: 'api' } }); expect(perform).not.toHaveBeenCalled();
    await expect(apiKeyActions.revoke(event('/cbt/keys', { role: 'member', form: { id: keyId, organization_id: tenantId }, perform }))).rejects.toMatchObject({ status: 403 });
    const unconfirmed = await apiKeyActions.roll(event('/cbt/keys', { form: { id: keyId, organization_id: tenantId }, perform }));
    expect(unconfirmed).toMatchObject({ status: 400 }); expect(perform).not.toHaveBeenCalled();
  });

  it('uses the shared API key mutation helper and metadata validation on successful creation', async () => {
    const perform = vi.fn<typeof fetch>().mockImplementation(async (_target, init) => init?.method === 'POST'
      ? json({ key: organizationKey, token: 'one-time-organization-fixture' }) : json({ keys: [] }));
    const result = await apiKeyActions.create(event('/cbt/keys', { form: { organization_id: tenantId, name: organizationKey.name, role: 'view' }, perform }));
    expect(result).toMatchObject({ operation: 'create', kind: 'api', organizationId: tenantId, data: { key: organizationKey, token: 'one-time-organization-fixture' } });
    expect(JSON.parse(String(perform.mock.calls[1][1]?.body))).toEqual({ name: organizationKey.name, role: 'view' });
  });

  it('allows scoped demo organization selection while keeping redirects in Telescope', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true }));
    await expect(profileActions.selectOrganization(event('/cbt/profile', { demo: true, form: { tenant_id: tenantId, redirect: 'https://evil.test' }, perform }))).rejects.toMatchObject({ status: 303, location: '/cbt' });
    const invalid = await profileActions.selectOrganization(event('/cbt/profile', { form: { tenant_id: 'other', redirect: '/cbt/profile' }, perform }));
    expect(invalid).toMatchObject({ status: 400, data: { section: 'organization' } });
    expect(perform).toHaveBeenCalledTimes(1);
  });

  it('proxies only the current avatar with private no-store headers and rejects arbitrary API paths', async () => {
    const perform = vi.fn<typeof fetch>().mockResolvedValue(new Response('image-fixture', { headers: { 'content-type': 'image/png' } }));
    const source = event('/cbt/profile/avatar', { perform });
    const response = await profileAvatar(source);
    expect(response.headers.get('cache-control')).toBe('private, no-store'); expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    await expect(accountApiResponse(source, 'https://evil.test/credentials')).rejects.toMatchObject({ status: 400 });
    await expect(accountApiResponse(source, '../system/users')).rejects.toMatchObject({ status: 400 });
    expect(perform).toHaveBeenCalledTimes(1);
  });
});
