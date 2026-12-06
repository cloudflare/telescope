import { sendTrace } from "./trace-transport.ts";
import { isTracingSuppressed } from "./als.ts";
import { formatTraceparent, type TraceContext } from "./context.ts";
import { resourceAttributes, stringAttr, numberAttr, type OtlpStringAttr } from "./resource.ts";
import { otlpSpanStatus } from "./span-status.ts";

/** Request-local transport limits for applications that require bounded export. */
export type SpanExportTransport = Pick<RequestInit, "redirect" | "signal">;

export interface ServerSpanInput {
  context: TraceContext;
  service: string;
  /** Span name; defaults to `${method} ${route}`. */
  name?: string;
  route: string;
  method: string;
  statusCode: number;
  startNs: bigint;
  endNs: bigint;
  attributes?: Record<string, string | number>;
  /** An exception raised while handling the request, when one was recorded. */
  error?: unknown;
  /** Distinguishes a thrown `undefined` from no exception. */
  failed?: boolean;
  transport?: SpanExportTransport;
}

/** @deprecated Use ServerSpanInput — kept for callers of exportHealthSpan. */
export type HealthSpanInput = ServerSpanInput;

interface OtlpIntAttr {
  key: string;
  value: { intValue: string };
}

type OtlpAttr = OtlpStringAttr | OtlpIntAttr | ReturnType<typeof numberAttr>;

function intAttr(key: string, value: number): OtlpIntAttr {
  return { key, value: { intValue: String(value) } };
}

/**
 * True when this process is Corridora ingest (the OTLP sink). Ingest still
 * exports SERVER spans for non-intake routes (postback); intake paths are
 * skipped in middleware to avoid recursive dogfood.
 */
export function isOtelSink(): boolean {
  const role = process.env.OTEL_SERVICE_ROLE?.trim().toLowerCase();
  if (role === "sink" || role === "ingest") return true;
  if (process.env.CORRIDORA_OTEL_SINK === "1" || process.env.CORRIDORA_OTEL_SINK === "true") {
    return true;
  }
  const name = (process.env.OTEL_SERVICE_NAME ?? "").trim().toLowerCase();
  return name === "ingest" || name === "corridora-ingest";
}

/** Global kill switch. Per-request opt-out is `?otel=0` / `X-Corridora-Otel: 0`. */
export function tracingEnabled(): boolean {
  return process.env.OTEL_TRACING_ENABLED !== "0" && !isTracingSuppressed();
}

/** OTLP / event intake paths that must never emit a postback span. */
export function isIngestIntakePath(path: string): boolean {
  return (
    path === "/v1/traces" ||
    path.startsWith("/v1/traces/") ||
    path === "/v1/metrics" ||
    path.startsWith("/v1/metrics/") ||
    path === "/v1/logs" ||
    path.startsWith("/v1/logs/") ||
    path === "/v1/otlp" ||
    path.startsWith("/v1/otlp/") ||
    path === "/v1/profiles" ||
    path.startsWith("/v1/profiles/") ||
    path === "/v1/event" ||
    path.startsWith("/v1/event/")
  );
}

export function requestTracingDisabled(
  url: string | undefined,
  headerValue?: string | null,
): boolean {
  if (headerValue === "0") return true;
  try {
    const parsed = new URL(url ?? "/", "http://local");
    return parsed.searchParams.get("otel") === "0";
  } catch {
    return false;
  }
}

function ingestConfig(): { url: string; key: string } | null {
  const base = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? process.env.OTEL_INGEST_URL)?.replace(
    /\/$/,
    "",
  );
  const key = (process.env.OTEL_SERVER_KEY ?? process.env.OTEL_INGEST_KEY)?.trim();
  if (!base || !key) {
    return null;
  }
  return { url: `${base}/v1/traces`, key };
}

function buildOtlpPayload(input: ServerSpanInput): string {
  const attrs: OtlpAttr[] = [
    stringAttr("http.method", input.method),
    stringAttr("http.route", input.route),
    intAttr("http.status_code", input.statusCode),
    stringAttr("ingest.source", "service_trace"),
  ];
  if (input.attributes) {
    for (const [key, value] of Object.entries(input.attributes)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        attrs.push(numberAttr(key, value));
      } else {
        attrs.push(stringAttr(key, String(value)));
      }
    }
  }

  const span: Record<string, unknown> = {
    traceId: input.context.traceId,
    spanId: input.context.spanId,
    name: input.name ?? `${input.method} ${input.route}`,
    kind: 2,
    startTimeUnixNano: input.startNs.toString(),
    endTimeUnixNano: input.endNs.toString(),
    attributes: attrs,
  };
  const status = otlpSpanStatus("server", input.statusCode, input.error, input.failed);
  if (status) {
    span.status = status;
  }
  if (input.context.parentSpanId) {
    span.parentSpanId = input.context.parentSpanId;
  }

  return JSON.stringify({
    resourceSpans: [
      {
        resource: {
          attributes: resourceAttributes(input.service),
        },
        scopeSpans: [
          {
            scope: { name: "@corridora/otel", version: "0.1.0" },
            spans: [span],
          },
        ],
      },
    ],
  });
}

/** Fire-and-forget SERVER span → ingest `/v1/traces`. */
export function exportServerSpan(input: ServerSpanInput): void {
  if (!tracingEnabled()) {
    return;
  }
  const cfg = ingestConfig();
  if (!cfg) {
    return;
  }

  const body = buildOtlpPayload(input);
  sendTrace(cfg.url, {
    ...input.transport,
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-corridora-key": cfg.key,
      "x-corridora-ingest-source": "service_trace",
      traceparent: formatTraceparent(input.context),
    },
    body,
  });
}

/** @deprecated Prefer exportServerSpan */
export function exportHealthSpan(input: HealthSpanInput): void {
  exportServerSpan(input);
}
