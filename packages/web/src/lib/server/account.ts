import { env } from '$env/dynamic/private';
import { error, fail, isHttpError, isRedirect, redirect, type RequestEvent, type ActionFailure } from '@sveltejs/kit';
import { avatarError, notificationThreshold } from '@corridora/design-system/forms.ts';
import { isUserPageSize, isUserRowClickMode, isUserDefaultLookback, isUserLandingPage, isUserTimeZone, isUserDateFormat,
  normalizeUserPreferences, type UserPreferences } from '../contracts/contracts/user-preferences.ts';
import { routeAccess } from '../../../(app)/product/host/access.ts';
import { matchAppRoute } from '../../../(app)/product/host/routes.ts';
import { loadAdminResource } from '../host/admin-data.ts';
import { adaptPlatformKeys, paginatePlatformKeys, mutatePlatformKey, type PlatformKeyOperation } from '../../../(app)/product/host/platform-keys.ts';
import type { AccountResult, AccountSection, PersonalApiKey, NotificationSettings, ProfilePageData } from '../../../(app)/product/host/account.ts';
import type { HostSession } from '../../../(app)/product/host/session.ts';
import { safeTelescopeRedirect, telescopeAuthHref } from '../auth.ts';
import { SESSION_COOKIE } from './auth.ts';

const accountPaths = /^(?:auth\/me(?:\/avatar)?|user\/api-key(?:\/roll)?|platform\/(?:overview|settings|api-keys(?:\/[a-f0-9-]{36}(?:\/(?:roll|revoke))?)?)|tenants\/select)$/i;
class AccountApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Only fixed account operations use the established Corridora session. */
export async function accountApiResponse(event: RequestEvent, path: string, init: RequestInit = {}): Promise<Response> {
  if (!accountPaths.test(path)) throw new AccountApiError(400, 'Unsupported account operation.');
  const headers = new Headers({ accept: 'application/json', origin: event.url.origin, 'x-forwarded-host': event.url.host });
  const cookie = event.cookies.get(SESSION_COOKIE);
  if (cookie) headers.set('cookie', `${SESSION_COOKIE}=${cookie}`);
  if (init.body) headers.set('content-type', 'application/json');
  return event.fetch(new URL(`/web/api/v1/${path}`, env.CORRIDORA_API_URL || 'http://127.0.0.1:3001'), {
    ...init, headers, credentials: 'omit', redirect: 'manual',
    signal: AbortSignal.any([event.request.signal, AbortSignal.timeout(20_000), ...(init.signal ? [init.signal] : [])]),
  });
}

async function accountApiJson<T>(event: RequestEvent, path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try { response = await accountApiResponse(event, path, init); }
  catch (cause) {
    if (cause instanceof AccountApiError || event.request.signal.aborted || init.signal?.aborted) throw cause;
    throw new AccountApiError(503, 'The Corridora account service is unavailable.');
  }
  const body = response.headers.get('content-type')?.includes('application/json') ? await response.json().catch(() => null) : null;
  if (!response.ok) throw new AccountApiError(response.status, typeof body?.message === 'string' ? body.message : 'The account request failed.');
  if (!body || typeof body !== 'object') throw new AccountApiError(502, 'The account service returned an invalid response.');
  return body as T;
}

function session(event: RequestEvent, mutation = false): HostSession {
  if (!event.locals.session) redirect(303, telescopeAuthHref('login', event.url.pathname + event.url.search));
  const value = event.locals.session as HostSession;
  if (mutation) {
    if (event.request.headers.get('origin') !== event.url.origin) error(403, 'A same-origin account request is required.');
    if (value.demo_mode) error(403, 'This demo account is read-only.');
  }
  return value;
}

function organization(event: RequestEvent, mutation = false) {
  const current = session(event, mutation);
  const access = routeAccess(matchAppRoute('/platform/keys')!, current);
  if (mutation && (!access.allowed || !access.canEdit || !current.selected_tenant_id)) error(403, 'Organization administrator access is required to change API keys.');
  return { current, organizationId: current.selected_tenant_id ?? '', canRead: access.allowed, canEdit: access.canEdit && !!current.selected_tenant_id };
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function personalKey(value: unknown): PersonalApiKey | null {
  if (value === null) return null;
  if (!object(value) || typeof value.id !== 'string' || !(value.label === null || typeof value.label === 'string')
    || !['active', 'disabled', 'revoked'].includes(String(value.status)) || typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at)))
    throw new AccountApiError(502, 'The account service returned invalid key metadata.');
  return { id: value.id, label: value.label as string | null, status: value.status as PersonalApiKey['status'], created_at: value.created_at };
}
function notifications(value: unknown): NotificationSettings {
  if (!object(value) || typeof value.overage_notify_email !== 'boolean'
    || !(value.overage_notify_pct === null || value.overage_notify_pct === undefined || typeof value.overage_notify_pct === 'number' && Number.isInteger(value.overage_notify_pct) && value.overage_notify_pct >= 1 && value.overage_notify_pct <= 99))
    throw new AccountApiError(502, 'Organization notification settings are unavailable.');
  return { overage_notify_email: value.overage_notify_email, overage_notify_pct: value.overage_notify_pct as number | null ?? null };
}

export async function loadProfile(event: RequestEvent): Promise<ProfilePageData> {
  const current = session(event);
  const canNotify = !!current.selected_tenant_id && routeAccess(matchAppRoute('/platform')!, current).canEdit;
  const [keyResult, notifyResult] = await Promise.allSettled([
    accountApiJson<{ api_key: unknown }>(event, 'user/api-key').then(value => personalKey(value.api_key)),
    canNotify ? accountApiJson(event, 'platform/overview').then(notifications) : Promise.resolve(null),
  ]);
  return { session: current, user: current.user, preferences: current.preferences, demoMode: current.demo_mode === true,
    organizations: current.user.is_system_admin ? current.tenants.filter(tenant => tenant.is_member === true) : current.tenants,
    key: keyResult.status === 'fulfilled' ? keyResult.value : null,
    keyError: keyResult.status === 'rejected' && !(keyResult.reason instanceof AccountApiError && keyResult.reason.status === 404) ? 'Your personal API key could not be loaded. Reload this page to try again.' : null,
    canNotify, notifications: notifyResult.status === 'fulfilled' ? notifyResult.value : null,
    notificationError: notifyResult.status === 'rejected' ? 'Organization notification settings could not be loaded.' : null };
}

function failure(section: AccountSection, cause: unknown): ActionFailure<AccountResult> {
  if (isRedirect(cause)) throw cause;
  return fail(cause instanceof AccountApiError || isHttpError(cause) ? cause.status : 400,
    { section, error: isHttpError(cause) ? cause.body.message : cause instanceof Error ? cause.message : 'The change could not be saved.' });
}
function accountAction(section: AccountSection, operation: (event: RequestEvent, form: FormData, current: HostSession) => Promise<AccountResult>) {
  return async (event: RequestEvent) => {
    const current = session(event, true);
    try { return await operation(event, await event.request.formData(), current); }
    catch (cause) { return failure(section, cause); }
  };
}
const text = (form: FormData, name: string) => String(form.get(name) ?? '');
function keyLabel(form: FormData): string | null {
  const label = text(form, 'label').trim();
  if (label.length > 120) throw new Error('Key name must be 120 characters or fewer.');
  return label || null;
}
async function keyChange(event: RequestEvent, path: string, init: RequestInit): Promise<{ key: PersonalApiKey | null; token?: string }> {
  const value = await accountApiJson<{ api_key: unknown; token?: unknown }>(event, path, init);
  const key = personalKey(value.api_key);
  const reveal = init.method === 'POST';
  if (reveal && (!key || typeof value.token !== 'string' || !value.token || value.token.length > 4096)) throw new AccountApiError(502, 'The account service did not return the new credential.');
  return { key, ...(reveal ? { token: value.token as string } : {}) };
}

export const profileActions = {
  profile: accountAction('profile', async (event, form, current) => {
    const full_name = text(form, 'full_name');
    if (full_name.length > 160 || /[\u0000-\u001f\u007f]/.test(full_name)) throw new Error('Name must be at most 160 characters without control characters.');
    const body: { full_name: string; avatar_data_url?: string } = { full_name };
    const avatar = form.get('avatar');
    if (avatar instanceof File && avatar.size) {
      const issue = avatarError(avatar); if (issue) throw new Error(issue);
      body.avatar_data_url = `data:${avatar.type};base64,${Buffer.from(await avatar.arrayBuffer()).toString('base64')}`;
    } else if (form.get('clear_avatar') === '1') body.avatar_data_url = '';
    const result = await accountApiJson<{ user: unknown }>(event, 'auth/me', { method: 'PATCH', body: JSON.stringify(body) });
    if (!object(result.user) || result.user.id !== current.user.id) throw new AccountApiError(502, 'The account service did not confirm your profile.');
    const user = { ...current.user };
    for (const key of ['full_name', 'first_name', 'last_name'] as const) if (typeof result.user[key] === 'string') user[key] = result.user[key];
    if (typeof result.user.has_avatar === 'boolean') user.has_avatar = result.user.has_avatar;
    return { section: 'profile', user, message: 'Profile saved.' };
  }),
  preferences: accountAction('preferences', async (event, form, current) => {
    const values = { page_size: Number(form.get('page_size')), row_click_mode: text(form, 'row_click_mode'), default_lookback: text(form, 'default_lookback'),
      landing_page: text(form, 'landing_page'), default_tenant_id: text(form, 'default_tenant_id') || null, timezone: text(form, 'timezone'), date_format: text(form, 'date_format') };
    if (!isUserPageSize(values.page_size) || !isUserRowClickMode(values.row_click_mode) || !isUserDefaultLookback(values.default_lookback) || !isUserLandingPage(values.landing_page)) throw new Error('Choose supported display and landing-page preferences.');
    if (!isUserTimeZone(values.timezone)) throw new Error('Choose a named timezone.');
    if (!isUserDateFormat(values.date_format)) throw new Error('Choose a supported date format.');
    if (values.default_tenant_id && !current.tenants.some(tenant => tenant.id === values.default_tenant_id && (!current.user.is_system_admin || tenant.is_member === true))) throw new Error('Choose an organization you belong to.');
    const result = await accountApiJson<{ preferences: UserPreferences }>(event, 'auth/me', { method: 'PATCH', body: JSON.stringify({ preferences: { ...values, landing_page: values.landing_page === '/rum/journeys' ? '/rum/funnels' : values.landing_page } }) });
    return { section: 'preferences', preferences: normalizeUserPreferences(result.preferences), message: 'Preferences saved.' };
  }),
  marketing: accountAction('marketing', async (event, form) => {
    const result = await accountApiJson<{ preferences: UserPreferences }>(event, 'auth/me', { method: 'PATCH', body: JSON.stringify({ preferences: { marketing_email_opt_in: form.get('marketing_email_opt_in') === '1' } }) });
    return { section: 'marketing', preferences: normalizeUserPreferences(result.preferences), message: 'Email preference saved.' };
  }),
  notifications: accountAction('notifications', async (event, form) => {
    organization(event, true);
    const value = { overage_notify_email: form.get('overage_notify_email') === '1', overage_notify_pct: notificationThreshold(form.get('overage_notify_pct_enabled') === '1', Number(form.get('overage_notify_pct'))) };
    await accountApiJson(event, 'platform/settings', { method: 'PATCH', body: JSON.stringify(value) });
    return { section: 'notifications', notifications: value, message: 'Notifications saved.' };
  }),
  createKey: accountAction('key', async (event, form) => ({ section: 'key', ...await keyChange(event, 'user/api-key', { method: 'POST', body: JSON.stringify({ label: keyLabel(form) }) }), message: 'Personal API key created.' })),
  updateKey: accountAction('key', async (event, form) => ({ section: 'key', ...await keyChange(event, 'user/api-key', { method: 'PATCH', body: JSON.stringify({ label: keyLabel(form), status: form.get('active') === '1' ? 'active' : 'disabled' }) }), message: 'Personal API key updated.' })),
  rollKey: accountAction('key', async (event, form) => {
    if (form.get('confirm') !== 'roll') throw new Error('Confirm rolling this key.');
    return { section: 'key', ...await keyChange(event, 'user/api-key/roll', { method: 'POST' }), message: 'Personal API key rolled.' };
  }),
  deleteKey: accountAction('key', async (event, form) => {
    if (form.get('confirm') !== 'delete') throw new Error('Confirm deleting this key.');
    await accountApiJson(event, 'user/api-key', { method: 'DELETE' });
    return { section: 'key', key: null, message: 'Personal API key deleted.' };
  }),
  selectOrganization: async (event: RequestEvent) => {
    const current = session(event);
    if (event.request.headers.get('origin') !== event.url.origin) error(403, 'A same-origin account request is required.');
    const form = await event.request.formData();
    const tenantId = text(form, 'tenant_id');
    if (!current.tenants.some(tenant => tenant.id === tenantId)) return fail(400, { section: 'organization' as const, error: 'Choose an available organization.' });
    try { await accountApiJson(event, 'tenants/select', { method: 'POST', body: JSON.stringify({ tenant_id: tenantId }) }); }
    catch (cause) { return failure('organization', cause); }
    redirect(303, safeTelescopeRedirect(text(form, 'redirect') || '/cbt/profile'));
  },
};

export async function loadApiKeys(event: RequestEvent) {
  const { organizationId, canRead, canEdit } = organization(event);
  const resource = await loadAdminResource({ signal: event.request.signal, organizationId, requiresOrganization: true, canRead,
    load: async signal => paginatePlatformKeys(adaptPlatformKeys(await accountApiJson(event, 'platform/api-keys', { signal }), 'api'), event.url.searchParams), empty: data => !data.rows.length });
  return { kind: 'api' as const, organizationId, canEdit, resource };
}
function keyAction(operation: PlatformKeyOperation) {
  return async (event: RequestEvent) => {
    const { organizationId } = organization(event, true);
    const result = await mutatePlatformKey({ kind: 'api', operation, organizationId, authorize: () => { organization(event, true); },
      form: () => event.request.formData(), signal: event.request.signal,
      request: (path, init) => accountApiJson(event, path, { method: init?.method, signal: init?.signal, ...(init?.body ? { body: JSON.stringify(init.body) } : {}) }) });
    return result.ok ? { operation, kind: 'api' as const, organizationId, feedback: result.feedback, data: result.data }
      : fail(result.statusCode, { operation, kind: 'api' as const, organizationId, feedback: result.feedback, values: result.values });
  };
}
export const apiKeyActions = { create: keyAction('create'), edit: keyAction('edit'), rename: keyAction('edit'), update: keyAction('edit'),
  status: keyAction('status'), roll: keyAction('roll'), revoke: keyAction('revoke') };

export async function profileAvatar(event: RequestEvent): Promise<Response> {
  const current = session(event);
  if (!current.user.has_avatar) error(404, 'No profile photo.');
  const response = await accountApiResponse(event, 'auth/me/avatar');
  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok || !/^image\/(png|jpeg|webp|gif)(?:;|$)/.test(contentType)) error(response.status === 404 ? 404 : 502, 'Profile photo unavailable.');
  return new Response(response.body, { headers: { 'content-type': contentType, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}
