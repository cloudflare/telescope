import { createHash, randomBytes } from 'node:crypto';
import { json, type RequestEvent } from '@sveltejs/kit';
import {
  isTelescopeSignInToken, TELESCOPE_AUTH_CONTINUE_PATH, telescopeSignInOrigin, telescopeSignInReturnPath,
} from '../shared/telescope-sign-in.ts';
import { SESSION_COOKIE } from './auth.ts';
import { telescopeLocationHref, telescopeRoutePath } from '../location-paths.ts';

export { TELESCOPE_AUTH_CALLBACK_PATH } from '../shared/telescope-sign-in.ts';

const DEFAULT_DASHBOARD_ORIGIN = 'https://app.corridora.ai';
const VERIFIER_COOKIE = '__Host-corridora_telescope_sign_in';
const SESSION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const COOKIE_OPTIONS = { path: '/', httpOnly: true, sameSite: 'lax', secure: true } as const;
const VERIFIER_OPTIONS = { ...COOKIE_OPTIONS, maxAge: 900 };
const PRIVATE_HEADERS = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };

type LoginEvent = Pick<RequestEvent, 'url' | 'cookies'>;

function runLocationLogin(event: LoginEvent, dashboard: string | undefined, returnTo: string, locationBase: string): { href: string; newVerifier?: string } {
  const configured = telescopeSignInOrigin(dashboard?.trim().replace(/\/$/, ''));
  if (locationBase) {
    const login = new URL('/login', configured ?? DEFAULT_DASHBOARD_ORIGIN);
    const path = telescopeSignInReturnPath(telescopeRoutePath(returnTo, locationBase)) ?? '/cbt/run';
    login.searchParams.set('redirect', telescopeLocationHref(path, locationBase));
    return { href: login.href };
  }
  const dashboardOrigin = configured && configured !== event.url.origin ? configured : DEFAULT_DASHBOARD_ORIGIN;
  const login = new URL('/login', dashboardOrigin);
  const origin = telescopeSignInOrigin(event.url.origin);
  if (!origin || origin === dashboardOrigin) {
    login.searchParams.set('redirect', '/cbt/locations');
    return { href: login.href };
  }
  const existing = event.cookies.get(VERIFIER_COOKIE);
  const verifier = isTelescopeSignInToken(existing) ? existing : randomBytes(32).toString('base64url');
  const continuation = new URL(TELESCOPE_AUTH_CONTINUE_PATH, dashboardOrigin);
  continuation.searchParams.set('origin', origin);
  continuation.searchParams.set('challenge', createHash('sha256').update(verifier).digest('base64url'));
  continuation.searchParams.set('returnTo', telescopeSignInReturnPath(returnTo) ?? '/cbt/run');
  login.searchParams.set('redirect', continuation.pathname + continuation.search);
  return { href: login.href, newVerifier: verifier === existing ? undefined : verifier };
}

export function runLocationLoginHref(event: LoginEvent, dashboard: string | undefined, returnTo: string, locationBase = ''): string {
  const { href, newVerifier } = runLocationLogin(event, dashboard, returnTo, locationBase);
  if (newVerifier) event.cookies.set(VERIFIER_COOKIE, newVerifier, VERIFIER_OPTIONS);
  return href;
}

export function runLocationLoginRedirect(event: RequestEvent, dashboard: string | undefined, returnTo: string, locationBase = ''): Response {
  const { href, newVerifier } = runLocationLogin(event, dashboard, returnTo, locationBase);
  const headers = new Headers(PRIVATE_HEADERS);
  // Hook responses bypass SvelteKit's normal cookie serialization.
  if (newVerifier) headers.append('set-cookie', event.cookies.serialize(VERIFIER_COOKIE, newVerifier, VERIFIER_OPTIONS));
  if (event.isDataRequest) return json({ type: 'redirect', location: href }, { headers });
  headers.set('location', href);
  return new Response(null, { status: 303, headers });
}

function signInFailure(status: 400 | 503): Response {
  const message = status === 400 ? 'This sign-in link expired. Open the run page and sign in again.' : 'Sign-in is temporarily unavailable. Try again shortly.';
  return new Response(message, { status, headers: PRIVATE_HEADERS });
}

function sessionFrom(response: Response): { value: string; maxAge: number } | null {
  const cookies = response.headers.getSetCookie().filter(value => value.startsWith(`${SESSION_COOKIE}=`));
  if (cookies.length !== 1) return null;
  const [session, ...options] = cookies[0].split(';');
  const value = session.slice(SESSION_COOKIE.length + 1);
  const lifetime = options.map(option => option.trim()).find(option => /^max-age=/i.test(option));
  const maxAge = Number(lifetime?.slice(8));
  const separator = value.indexOf('.');
  return SESSION_ID.test(value.slice(0, separator)) && isTelescopeSignInToken(value.slice(separator + 1))
    && Number.isSafeInteger(maxAge) && maxAge > 0 ? { value, maxAge } : null;
}

export async function finishRunLocationSignIn(event: RequestEvent, apiBase: string): Promise<Response> {
  const { url, request, cookies, fetch } = event;
  const code = url.searchParams.get('code');
  const returnTo = telescopeSignInReturnPath(url.searchParams.get('returnTo'));
  const origin = telescopeSignInOrigin(url.origin);
  const verifier = cookies.get(VERIFIER_COOKIE);
  if (url.searchParams.size !== 2 || !origin || !returnTo || !isTelescopeSignInToken(code) || !isTelescopeSignInToken(verifier)) {
    return signInFailure(400);
  }
  let session: ReturnType<typeof sessionFrom>;
  try {
    const response = await fetch(new URL('/web/api/v1/auth/cbt/exchange', apiBase), {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', origin },
      body: JSON.stringify({ origin, code, verifier }), credentials: 'omit', redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
    });
    if (!response.ok) return signInFailure(response.status >= 500 ? 503 : 400);
    session = sessionFrom(response);
  } catch { return signInFailure(503); }
  if (!session) return signInFailure(503);
  cookies.delete(VERIFIER_COOKIE, COOKIE_OPTIONS);
  cookies.set(SESSION_COOKIE, session.value, { ...COOKIE_OPTIONS, maxAge: session.maxAge });
  return new Response(null, { status: 303, headers: { ...PRIVATE_HEADERS, location: returnTo } });
}
