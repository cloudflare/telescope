import { analyticsConsent, type AnalyticsConsentSnapshot } from '../../src/lib/shared/browser-consent.ts';
import { telescopeLocationHref, telescopeRoutePath } from '../../src/lib/location-paths.ts';

export const TELESCOPE_CLIENT_TELEMETRY_ROUTES = [
  'home', 'run', 'progress', 'history', 'report', 'account', 'agents', 'upload', 'forwarding',
] as const;
export const TELESCOPE_CLIENT_NAVIGATION_TYPES = ['document', 'client'] as const;
export const MAX_TELESCOPE_CLIENT_NAVIGATION_MS = 120_000;

type TelescopeTelemetryRoute = typeof TELESCOPE_CLIENT_TELEMETRY_ROUTES[number];
type TelescopeNavigationType = typeof TELESCOPE_CLIENT_NAVIGATION_TYPES[number];

export interface TelescopeClientTiming {
  route: TelescopeTelemetryRoute;
  navigation: TelescopeNavigationType;
  startedAtUnixMs: number;
  durationMs: number;
}

type TimingConsentStore = Pick<typeof analyticsConsent, 'getSnapshot' | 'subscribe'>;

/** A timing belongs only to the grant under which its observation began. */
export function telescopeTimingHasConsent(
  timing: TelescopeClientTiming,
  revision: number,
  snapshot: AnalyticsConsentSnapshot,
  timeOrigin = performance.timeOrigin,
): boolean {
  return snapshot.state === 'granted' && snapshot.revision === revision
    && snapshot.grantedAt !== null && timing.startedAtUnixMs >= timeOrigin + snapshot.grantedAt;
}

export function telescopeTelemetryRoute(url: URL, locationBase = ''): TelescopeTelemetryRoute | undefined {
  if (url.searchParams.get('otel') === '0') return;
  const path = telescopeRoutePath(url.pathname, locationBase).replace(/\/$/, '');
  switch (path) {
    case '/cbt': return 'home';
    case '/cbt/run': return 'run';
    case '/cbt/results': return 'history';
    case '/cbt/profile':
    case '/cbt/keys': return 'account';
    case '/cbt/agents': return 'agents';
    case '/cbt/upload': return 'upload';
    case '/cbt/forwarding': return 'forwarding';
  }
  if (/^\/cbt\/runs\/[^/]+$/.test(path)) return 'progress';
  if (/^\/cbt\/results\/[^/]+$/.test(path)) return 'report';
}

export function telescopeNavigationTiming(
  route: TelescopeTelemetryRoute,
  navigation: TelescopeNavigationType,
  timeOrigin: number,
  start: number,
  end: number,
): TelescopeClientTiming | undefined {
  // Rounding up could admit a request that began just before its grant.
  const startedAtUnixMs = Math.floor(timeOrigin + start);
  const durationMs = Math.round(end - start);
  if (!Number.isSafeInteger(startedAtUnixMs) || startedAtUnixMs <= 0 || start < 0 || end < start
      || !Number.isSafeInteger(durationMs) || durationMs > MAX_TELESCOPE_CLIENT_NAVIGATION_MS) return;
  return { route, navigation, startedAtUnixMs, durationMs };
}

export function sendTelescopeClientTiming(
  { route, navigation, startedAtUnixMs, durationMs }: TelescopeClientTiming,
  revision: number,
  perform = fetch,
  consent: TimingConsentStore = analyticsConsent,
  locationBase = '',
): void {
  const timing = { route, navigation, startedAtUnixMs, durationMs };
  if (!telescopeTimingHasConsent(timing, revision, consent.getSnapshot())) return;
  const controller = new AbortController();
  const unsubscribe = consent.subscribe(snapshot => {
    if (!telescopeTimingHasConsent(timing, revision, snapshot)) controller.abort();
  });
  // subscribe() reads the current choice again. Withdrawal during registration
  // must not leave a dispatch queued behind a stale initial grant.
  if (controller.signal.aborted || !telescopeTimingHasConsent(timing, revision, consent.getSnapshot())) {
    unsubscribe();
    return;
  }
  try {
    void perform(telescopeLocationHref('/cbt/telemetry/client', locationBase), {
      method: 'POST',
      body: JSON.stringify(timing),
      headers: { 'content-type': 'application/json', 'x-corridora-analytics-consent': 'granted' },
      signal: controller.signal,
      mode: 'same-origin',
      credentials: 'same-origin',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
      keepalive: true,
    }).catch(() => undefined).finally(unsubscribe);
  } catch {
    unsubscribe();
  }
}
