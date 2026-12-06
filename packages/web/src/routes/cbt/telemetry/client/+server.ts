import { env } from '$env/dynamic/private';
import {
  canReportClientTiming, clientTelemetryConfig, exportClientTiming, readClientTiming,
} from '../../../../lib/server/client-telemetry.ts';
import { runLocationEnabled } from '../../../../lib/server/local-controller.ts';
import type { RequestHandler } from './$types.ts';

const empty = (status: number) => new Response(null, { status, headers: { 'cache-control': 'private, no-store' } });

export const POST: RequestHandler = async ({ request, url, locals }) => {
  const config = clientTelemetryConfig(env);
  if (!config) return empty(404);
  if (request.headers.get('origin') !== url.origin) return empty(403);
  if (!locals.session) return empty(401);
  if (!canReportClientTiming(locals.session, runLocationEnabled(env))) return empty(403);
  if (request.headers.get('x-corridora-analytics-consent') !== 'granted') return empty(403);
  if (request.headers.get('x-corridora-otel') === '0' || url.searchParams.get('otel') === '0') return empty(204);
  const timing = await readClientTiming(request);
  if (!timing) return empty(400);
  return empty(await exportClientTiming(config, timing, request.signal));
};
