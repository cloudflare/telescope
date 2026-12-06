import { randomBytes } from 'node:crypto';
import type { CorridoraSession } from '../../types.ts';
import {
  MAX_TELESCOPE_CLIENT_NAVIGATION_MS, TELESCOPE_CLIENT_NAVIGATION_TYPES, TELESCOPE_CLIENT_TELEMETRY_ROUTES,
  type TelescopeClientTiming,
} from '../../../(app)/telescope/client-telemetry.ts';

const MAX_BODY_BYTES = 512;
const MAX_CLOCK_SKEW_MS = 10_000;
const MAX_AGE_MS = 300_000;
const MAX_EXPORTS_PER_MINUTE = 120;
const MAX_PENDING_EXPORTS = 8;
let windowEnd = 0;
let exportsInWindow = 0;
let pendingExports = 0;

/** Only the run location's authorized operators can submit browser telemetry there. */
export function canReportClientTiming(session: CorridoraSession | null, runLocation: boolean): boolean {
  return !!session && !session.demo_mode && (!runLocation || session.user.is_system_admin === true);
}

export function clientTelemetryConfig(env: Record<string, string | undefined>) {
  if (env.TELESCOPE_CLIENT_TELEMETRY_ENABLED !== 'true' || env.OTEL_TRACING_ENABLED === '0'
    || env.OTEL_SDK_DISABLED === 'true') return null;
  const key = env.OTEL_SERVER_KEY?.trim();
  if (!key) return null;
  try {
    const url = new URL(env.OTEL_EXPORTER_OTLP_ENDPOINT ?? '');
    const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
      || url.username || url.password || url.search || url.hash) return null;
    url.pathname = `${url.pathname.replace(/\/+$/, '')}/v1/traces`;
    return { url, key };
  } catch {
    return null;
  }
}

/** Read a bounded JSON envelope even when the caller sends chunked content. */
export async function readClientTiming(request: Request, now = Date.now()): Promise<TelescopeClientTiming | null> {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json'
    || Number(request.headers.get('content-length')) > MAX_BODY_BYTES || !request.body) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(MAX_BODY_BYTES);
  let used = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (used + value.byteLength > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      buffer.set(value, used);
      used += value.byteLength;
    }
    const timing = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, used)));
    if (!timing || typeof timing !== 'object' || Object.keys(timing).length !== 4) return null;
    const { route, navigation, startedAtUnixMs, durationMs } = timing;
    if (!TELESCOPE_CLIENT_TELEMETRY_ROUTES.some(value => value === route)
      || !TELESCOPE_CLIENT_NAVIGATION_TYPES.some(value => value === navigation)
      || !Number.isSafeInteger(startedAtUnixMs) || startedAtUnixMs < now - MAX_AGE_MS
      || !Number.isSafeInteger(durationMs) || durationMs < 0 || durationMs > MAX_TELESCOPE_CLIENT_NAVIGATION_MS
      || startedAtUnixMs + durationMs > now + MAX_CLOCK_SKEW_MS) return null;
    return { route, navigation, startedAtUnixMs, durationMs };
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

/** Rebuild the OTLP envelope with server-owned identity, IDs and attributes. */
export async function exportClientTiming(config: NonNullable<ReturnType<typeof clientTelemetryConfig>>,
  timing: TelescopeClientTiming, signal?: AbortSignal): Promise<204 | 429 | 503> {
  if (signal?.aborted) return 204;
  const now = Date.now();
  if (now >= windowEnd) {
    windowEnd = now + 60_000;
    exportsInWindow = 0;
  }
  if (pendingExports >= MAX_PENDING_EXPORTS || exportsInWindow >= MAX_EXPORTS_PER_MINUTE) return 429;
  pendingExports++;
  exportsInWindow++;
  const startNs = BigInt(timing.startedAtUnixMs) * 1_000_000n;
  const endNs = startNs + BigInt(timing.durationMs) * 1_000_000n;
  const body = { resourceSpans: [{
    resource: { attributes: [{ key: 'service.name', value: { stringValue: 'corridora-telescope-client' } }] },
    scopeSpans: [{ scope: { name: 'corridora.telescope.browser' }, spans: [{
      traceId: randomBytes(16).toString('hex'), spanId: randomBytes(8).toString('hex'),
      name: `telescope ${timing.navigation} ${timing.route}`, kind: 1,
      startTimeUnixNano: startNs.toString(), endTimeUnixNano: endNs.toString(),
      attributes: [
        { key: 'telescope.ui.route', value: { stringValue: timing.route } },
        { key: 'telescope.navigation.type', value: { stringValue: timing.navigation } },
      ],
    }] }],
  }] };
  try {
    const response = await fetch(config.url, {
      method: 'POST', redirect: 'error', signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(2_000)]) : AbortSignal.timeout(2_000),
      headers: { 'content-type': 'application/json', 'x-corridora-key': config.key,
        'x-corridora-ingest-source': 'service_trace' },
      body: JSON.stringify(body),
    });
    void response.body?.cancel().catch(() => {});
    return response.ok ? 204 : 503;
  } catch {
    return 503;
  } finally {
    pendingExports--;
  }
}
