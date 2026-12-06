import { env } from '$env/dynamic/private';
import { safeTelescopeRedirect } from '../../../../lib/auth.ts';
import { proxyAuth, RETURN_COOKIE } from '../../../../lib/server/auth.ts';
import type { RequestHandler } from './$types.ts';

/** Runs the existing Corridora account operations on Telescope's origin. */
export const POST: RequestHandler = async ({ request, params, fetch, cookies, url }) => {
  const response = await proxyAuth(request, params.operation, env.CORRIDORA_API_URL || 'http://127.0.0.1:3001', fetch);
  if (response.ok && ['preview-signup', 'forgot-password'].includes(params.operation)) {
    cookies.set(RETURN_COOKIE, safeTelescopeRedirect(url.searchParams.get('redirect')), {
      path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 86_400,
    });
  }
  if (response.ok && ['login', 'logout', 'verify-email', 'accept-invite'].includes(params.operation)) cookies.delete(RETURN_COOKIE, { path: '/' });
  return response;
};
