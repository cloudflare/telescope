import { isHttpError, isRedirect, type Handle } from '@sveltejs/kit';
import { telescopeRoutePath } from '../location-paths.ts';
import { getTraceContext, runWithTraceContext } from './otel/als.ts';
import { childTraceContext, clientTracingEnabled, exportClientSpan } from './otel/client.ts';
import { formatTraceparent, newRootTraceContext, parseTraceparent } from './otel/context.ts';
import { requestTracingDisabled, tracingEnabled, type SpanExportTransport } from './otel/export.ts';
import { recordRequestTrace } from './otel/record.ts';
import { spanTimes } from './otel/time.ts';

const SERVICE = 'corridora-telescope-server';
const CLIENT_RELAY_ROUTE = '/cbt/telemetry/client';

function exportTransport(): SpanExportTransport {
  return { redirect: 'error', signal: AbortSignal.timeout(2_000) };
}

/** Trace request outcomes using SvelteKit's route template, never a request path or error body. */
export const traceTelescopeRequests: Handle = async ({ event, resolve }) => {
  const path = telescopeRoutePath(event.url.pathname, process.env.TELESCOPE_LOCAL_UI_BASE ?? '');
  if (!tracingEnabled() || path.startsWith('/_app/') || event.route.id === CLIENT_RELAY_ROUTE
    || requestTracingDisabled(event.url.href, event.request.headers.get('x-corridora-otel'))) {
    return resolve(event);
  }
  const traceparent = event.request.headers.get('traceparent')?.trim();
  const incoming = traceparent?.startsWith('00-') ? parseTraceparent(traceparent) : null;
  const context = incoming && incoming.traceId !== '0'.repeat(32) && incoming.parentSpanId !== '0'.repeat(16)
    ? incoming : newRootTraceContext();
  if (!context.sampled) return resolve(event);
  const startedAt = performance.now();
  let statusCode = 500;
  try {
    const response = await runWithTraceContext(context, () => resolve(event));
    statusCode = response.status;
    return response;
  } catch (cause) {
    if (isRedirect(cause) || isHttpError(cause)) statusCode = cause.status;
    throw cause;
  } finally {
    recordRequestTrace(null, {
      context, service: SERVICE, route: event.route.id ?? '/(unmatched)',
      method: event.request.method, statusCode, startedAt, transport: exportTransport(),
    });
  }
};

export type ControllerOperation =
  | 'job.list' | 'job.submit' | 'job.read' | 'job.cancel'
  | 'result.list' | 'result.read' | 'result.export' | 'artifact.read';

/** Trace a validated loopback controller request without exposing its address or inputs. */
export async function fetchLocalController(
  perform: typeof fetch, target: URL, options: RequestInit, operation: ControllerOperation,
): Promise<Response> {
  const parent = getTraceContext();
  if (!parent?.sampled || !clientTracingEnabled()) return perform(target, options);
  const context = childTraceContext(parent);
  const startedAt = performance.now();
  const headers = new Headers(options.headers);
  headers.set('traceparent', formatTraceparent(context));
  let statusCode: number | undefined;
  try {
    const response = await perform(target, { ...options, headers });
    statusCode = response.status;
    return response;
  } finally {
    exportClientSpan({
      context, service: SERVICE, name: `telescope.controller.${operation}`, ...spanTimes(startedAt),
      attributes: { 'http.request.method': options.method ?? 'GET' }, statusCode,
      failed: statusCode === undefined, transport: exportTransport(),
    });
  }
}
