import { base } from '$app/paths';
import { env } from '$env/dynamic/private';
import { error, redirect, type Handle } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import { isProtectedTelescopePath, isTelescopeAuthPage, telescopeAuthHref } from './lib/auth.ts';
import { telescopeLocationHref, telescopeRoutePath } from './lib/location-paths.ts';
import { resolveSession, SESSION_COOKIE } from './lib/server/auth.ts';
import { localControllerEnabled, runLocationCentralHref, runLocationEnabled, runLocationPage } from './lib/server/local-controller.ts';
import { managedRunConfiguration, managedRunLocation, runLocationAccess } from './lib/server/managed-runs.ts';
import { isTrustedLocationProxy, LOCATION_PROXY_TOKEN_HEADER } from './lib/server/location-proxy.mjs';
import { runLocationLoginRedirect, TELESCOPE_AUTH_CALLBACK_PATH } from './lib/server/sign-in.ts';
import { traceTelescopeRequests } from './lib/server/telemetry.ts';
import { isRetiredTelescopePath } from './lib/host/cbt-routing.ts';

/** Shares Corridora identity and enforces authentication before rendering reports. */
const handleTelescope: Handle = async ({ event, resolve }) => {
  if (isRetiredTelescopePath(event.url.pathname)) error(404, 'Page not found.');
  event.locals.session = null;
  event.locals.sessionError = '';
  const runLocation = runLocationEnabled(env);
  if (base && (!runLocation || !isTrustedLocationProxy(event.request.headers.get(LOCATION_PROXY_TOKEN_HEADER), env.TELESCOPE_LOCATION_PROXY_TOKEN))) {
    error(404, 'Page not found at this run location.');
  }
  const path = telescopeRoutePath(event.url.pathname.replace(/\/__data\.json$/, ''), base);
  const managed = managedRunLocation(env);
  const access = runLocationAccess(env);
  const operatorOnly = access === 'operator';
  const locationPath = path.replace(/\/$/, '') || '/';
  const locationRun = runLocation && runLocationPage(locationPath);
  const locationApi = runLocation && locationPath.startsWith('/cbt/local-api/');
  const managedApi = managed && locationPath.startsWith('/cbt/managed-api/');
  const signInCallback = runLocation && !base && locationPath === TELESCOPE_AUTH_CALLBACK_PATH;
  const signIn = (returnTo: string) => runLocationLoginRedirect(event, env.CORRIDORA_DASHBOARD_URL, returnTo, base);
  if (managed && locationApi) error(404, 'Page not found at this run location.');
  if (runLocation && ['/login', '/cbt/login'].includes(locationPath) && ['GET', 'HEAD'].includes(event.request.method)) {
    return signIn(event.url.searchParams.get('redirect') ?? telescopeLocationHref('/cbt/run', base));
  }
  if (runLocation && !locationRun && !locationApi && !managedApi && !signInCallback && !path.startsWith('/_app/')) {
    if (locationPath === '/' || locationPath === '/cbt') redirect(303, telescopeLocationHref('/cbt/run', base));
    if (/^\/cbt\/(results|profile|keys|signup|forgot-password|reset-password|verify|accept-invite)(?:\/|$)/.test(locationPath)
      && event.request.method === 'GET') redirect(303, runLocationCentralHref(env));
    const allowed = ['/cbt/health', '/cbt/telemetry/client'];
    if (!base) allowed.push('/cbt/logout', '/cbt/auth-api/logout');
    if (!allowed.includes(locationPath)) {
      error(404, 'Page not found at this run location.');
    }
  }
  const sessionCookie = event.cookies.get(SESSION_COOKIE);
  if ((!managedApi || operatorOnly) && !signInCallback && !path.startsWith('/_app/') && !path.startsWith('/cbt/auth-api/')) {
    const state = await resolveSession(event.request, sessionCookie, env.CORRIDORA_API_URL || 'http://127.0.0.1:3001', event.fetch);
    event.locals.session = state.session;
    event.locals.sessionError = state.sessionError;
    if (state.expired) event.cookies.delete(SESSION_COOKIE, { path: '/' });
  }
  if (locationRun || locationApi || (managedApi && operatorOnly)) {
    if (event.locals.sessionError) error(503, event.locals.sessionError);
    const session = event.locals.session;
    if (!session) {
      if (locationApi || managedApi) error(401, 'Sign in to run tests at this location.');
      return signIn(event.url.pathname.replace(/\/$/, '') + event.url.search);
    }
    if (operatorOnly && (session.demo_mode || !session.user.is_system_admin)) {
      error(403, 'This location is available to Corridora system administrators.');
    }
    if (session.demo_mode) error(403, 'Sign in with your own Corridora account to run tests.');
    if (managed && !managedRunConfiguration(env)) error(503, 'The run location is temporarily unavailable.');
    if (!managed && !localControllerEnabled(env)) error(503, 'The run location controller is unavailable.');
  }
  if (isProtectedTelescopePath(path)) {
    if (event.locals.sessionError) error(503, event.locals.sessionError);
    if (!event.locals.session) redirect(303, telescopeAuthHref('login', path + event.url.search));
  }
  const response = await resolve(event);
  response.headers.set('cache-control', 'private, no-store');
  response.headers.set('referrer-policy', signInCallback || isTelescopeAuthPage(path) ? 'no-referrer' : 'same-origin');
  return response;
};

export const handle = sequence(traceTelescopeRequests, handleTelescope);
