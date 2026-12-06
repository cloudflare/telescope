import type { CorridoraSession, CorridoraTenant, CorridoraUser } from '../../types.ts';
import { normalizeUserPreferences } from '../contracts/contracts/user-preferences.ts';

export const SESSION_COOKIE = 'corridora_session';
export const RETURN_COOKIE = 'corridora_telescope_return';
const AUTH_FIELDS: Record<string, string[]> = {
  login: ['username', 'password'],
  logout: [],
  'preview-signup': ['organization_name', 'email', 'turnstile_token'],
  'forgot-password': ['email'],
  'reset-password': ['token', 'password'],
  'verify-email': ['token'],
  invite: ['token'],
  'accept-invite': ['token', 'password', 'name'],
};
const RESPONSE_HEADERS = {
  'content-type': 'application/json',
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
};
const failure = (status: number, message: string): Response =>
  new Response(JSON.stringify({ message }), { status, headers: RESPONSE_HEADERS });

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const profileText = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 512 && !/[\u0000-\u001f\u007f]/.test(value);

/** Keep only account UI fields; tenant roles are accepted solely from the verified auth/me response. */
function accountContext(source: Record<string, unknown>): Omit<CorridoraSession, 'user'> {
  const tenants: CorridoraTenant[] = [];
  const ids = new Set<string>();
  if (Array.isArray(source.tenants)) for (const tenant of source.tenants) {
    if (!record(tenant) || !profileText(tenant.id) || !profileText(tenant.name) || !profileText(tenant.slug)
      || !['member', 'tenant_admin', 'system_admin'].includes(String(tenant.role)) || ids.has(tenant.id)) continue;
    ids.add(tenant.id);
    tenants.push({ id: tenant.id, name: tenant.name, slug: tenant.slug, role: tenant.role as CorridoraTenant['role'],
      ...(typeof tenant.is_member === 'boolean' ? { is_member: tenant.is_member } : {}),
      ...(typeof tenant.is_active === 'boolean' ? { is_active: tenant.is_active } : {}),
      ...(tenant.member_role === 'member' || tenant.member_role === 'tenant_admin' ? { member_role: tenant.member_role } : {}) });
  }
  const selected = tenants.find(tenant => tenant.id === source.selected_tenant_id) ?? null;
  const subscription = record(source.subscription) && profileText(source.subscription.banner) && profileText(source.subscription.status)
    ? { banner: source.subscription.banner, status: source.subscription.status } : null;
  return {
    tenants, selected_tenant_id: selected?.id ?? null, selected_tenant: selected,
    preferences: normalizeUserPreferences(record(source.preferences) ? source.preferences : undefined),
    demo_mode: source.demo_mode === true,
    subscription,
    ...(typeof source.can_edit_blog === 'boolean' ? { can_edit_blog: source.can_edit_blog } : {}),
  };
}

function apiHeaders(request: Request, sessionCookie?: string): Headers {
  const source = new URL(request.url);
  const headers = new Headers({ accept: 'application/json', origin: source.origin, 'x-forwarded-host': source.host });
  if (sessionCookie) headers.set('cookie', `${SESSION_COOKIE}=${sessionCookie}`);
  return headers;
}

/** Resolves a real Corridora session; a browser cookie alone never grants access. */
export async function resolveSession(
  request: Request,
  sessionCookie: string | undefined,
  base: string,
  perform: typeof fetch = fetch,
): Promise<{ session: CorridoraSession | null; sessionError: string; expired: boolean }> {
  if (!sessionCookie) return { session: null, sessionError: '', expired: false };
  try {
    const response = await perform(new URL('/web/api/v1/auth/me', base), {
      headers: apiHeaders(request, sessionCookie), credentials: 'omit', redirect: 'manual',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
    });
    if (response.status === 401) return { session: null, sessionError: '', expired: true };
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Invalid session response');
    const data: unknown = await response.json();
    if (!record(data) || !record(data.user)) throw new Error('Invalid session profile');
    const source = data.user;
    if (typeof source.id !== 'string' || !source.id || typeof source.username !== 'string' || !source.username) throw new Error('Invalid session profile');
    const user: CorridoraUser = { id: source.id, username: source.username, is_system_admin: source.is_system_admin === true };
    for (const field of ['full_name', 'first_name', 'last_name'] as const) {
      if (typeof source[field] === 'string') user[field] = source[field];
    }
    if (typeof source.email === 'string' || source.email === null) user.email = source.email;
    if (typeof source.has_avatar === 'boolean') user.has_avatar = source.has_avatar;
    return { session: { user, ...accountContext(data) }, sessionError: '', expired: false };
  } catch {
    return { session: null, sessionError: 'Your Corridora session could not be checked. Please try again.', expired: false };
  }
}

/** Forwards fixed account operations to the same Corridora user and session system. */
export async function proxyAuth(
  request: Request,
  operation: string,
  base: string,
  perform: typeof fetch = fetch,
): Promise<Response> {
  if (request.method !== 'POST' || !Object.hasOwn(AUTH_FIELDS, operation)) return failure(404, 'Authentication operation not found.');
  const source = new URL(request.url);
  if (request.headers.get('origin') !== source.origin) return failure(403, 'A same-origin authentication request is required.');
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')) return failure(415, 'Authentication requires JSON.');
  let body: Record<string, string>;
  try {
    const reader = request.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 16_384) { await reader.cancel(); return failure(413, 'Authentication payload is too large.'); }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || Object.entries(data).some(([key, value]) => !AUTH_FIELDS[operation].includes(key) || typeof value !== 'string')) return failure(400, 'Invalid authentication fields.');
    body = data as Record<string, string>;
  } catch { return failure(400, 'Invalid authentication payload.'); }
  if (AUTH_FIELDS[operation].filter(key => key !== 'name' && key !== 'turnstile_token').some(key => !body[key]?.trim())) return failure(400, 'Complete the required fields.');
  if (['reset-password', 'accept-invite'].includes(operation) && body.password.length < 8) return failure(400, 'Use at least eight characters.');
  const target = new URL(`/web/api/v1/auth/${operation}`, base);
  if (operation === 'invite') target.searchParams.set('token', body.token);
  const cookie = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  const headers = apiHeaders(request, cookie);
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set('cf-connecting-ip', clientIp);
  headers.set('content-type', 'application/json');
  try {
    const response = await perform(target, {
      method: operation === 'invite' ? 'GET' : 'POST', headers,
      body: operation === 'invite' ? undefined : JSON.stringify(body),
      credentials: 'omit', redirect: 'manual',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) return failure(502, 'The authentication service did not return a valid response.');
    const output = new Headers(RESPONSE_HEADERS);
    for (let cookie of response.headers.getSetCookie()) {
      if (!cookie.trim().startsWith(`${SESSION_COOKIE}=`)) continue;
      cookie = cookie.replace(/;\s*Domain=[^;]*/ig, '');
      if (source.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(source.hostname)) cookie = cookie.replace(/;\s*Secure(?=;|$)/ig, '');
      output.append('set-cookie', cookie);
    }
    const retry = response.headers.get('retry-after');
    if (retry) output.set('retry-after', retry);
    return new Response(response.body, { status: response.status, headers: output });
  } catch { return failure(503, 'The Corridora authentication service is unavailable.'); }
}
