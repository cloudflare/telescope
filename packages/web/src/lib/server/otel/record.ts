import type { IncomingMessage } from "node:http";
import { getTraceContext } from "./als.ts";
import { resolveTraceContext } from "./context.ts";
import { spanTimes } from "./time.ts";
import {
  exportServerSpan,
  isIngestIntakePath,
  isOtelSink,
  requestTracingDisabled,
  tracingEnabled,
  type SpanExportTransport,
} from "./export.ts";

export interface RequestTraceOptions {
  service: string;
  route: string;
  method?: string;
  statusCode: number;
  startedAt: number;
  traceparent?: string | null;
  /** Full request URL (path + query) for `?otel=0` detection. */
  url?: string | null;
  /** Raw `X-Corridora-Otel` header value. */
  otelHeader?: string | null;
  attributes?: Record<string, string | number>;
  /** An exception raised while handling the request, when one was recorded. */
  error?: unknown;
  /** Distinguishes a thrown `undefined` from no exception. */
  failed?: boolean;
  /** Prefer this TraceContext (e.g. from ALS) so CLIENT children share the SERVER span. */
  context?: ReturnType<typeof resolveTraceContext>;
  transport?: SpanExportTransport;
}

function headerValue(req: IncomingMessage | null, name: string): string | undefined {
  if (!req) return undefined;
  const value = req.headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}

/** Record a SERVER span after a request finishes (SvelteKit / ad-hoc handlers). */
export function recordRequestTrace(req: IncomingMessage | null, opts: RequestTraceOptions): void {
  if (!tracingEnabled()) return;

  const otelHeader = opts.otelHeader ?? headerValue(req, "x-corridora-otel");
  const url = opts.url ?? req?.url ?? opts.route;
  if (requestTracingDisabled(url ?? undefined, otelHeader)) return;

  if (isOtelSink() && isIngestIntakePath(opts.route)) return;

  const context =
    opts.context ??
    getTraceContext() ??
    resolveTraceContext(opts.traceparent ?? headerValue(req, "traceparent"));

  exportServerSpan({
    context,
    service: opts.service,
    route: opts.route,
    method: opts.method ?? "GET",
    statusCode: opts.statusCode,
    ...spanTimes(opts.startedAt),
    attributes: opts.attributes,
    error: opts.error,
    failed: opts.failed,
    transport: opts.transport,
  });
}
