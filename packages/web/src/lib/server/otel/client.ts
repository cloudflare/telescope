import { sendTrace } from "./trace-transport.ts";
import {
  formatTraceparent,
  newRootTraceContext,
  randomSpanId,
  type TraceContext,
} from "./context.ts";
import { getTraceContext } from "./als.ts";
import { isOtelSink, tracingEnabled, type SpanExportTransport } from "./export.ts";
import { resourceAttributes, stringAttr, numberAttr, type OtlpStringAttr } from "./resource.ts";
import { otlpSpanStatus } from "./span-status.ts";
import { spanTimes } from "./time.ts";

export interface ClientSpanInput {
  context: TraceContext;
  service?: string;
  name: string;
  startNs: bigint;
  endNs: bigint;
  attributes?: Record<string, string | number>;
  /** HTTP response status, when this CLIENT span represents an HTTP call. */
  statusCode?: number;
  error?: unknown;
  /** Distinguishes a thrown `undefined` from no exception. */
  failed?: boolean;
  transport?: SpanExportTransport;
}

interface OtlpIntAttr {
  key: string;
  value: { intValue: string };
}

type OtlpAttr = OtlpStringAttr | OtlpIntAttr | ReturnType<typeof numberAttr>;

function intAttr(key: string, value: number): OtlpIntAttr {
  return { key, value: { intValue: String(value) } };
}

function ingestConfig(): { url: string; key: string } | null {
  const base = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? process.env.OTEL_INGEST_URL)?.replace(
    /\/$/,
    "",
  );
  const key = (process.env.OTEL_SERVER_KEY ?? process.env.OTEL_INGEST_KEY)?.trim();
  if (!base || !key) return null;
  return { url: `${base}/v1/traces`, key };
}

/** True unless OTEL_CLIENT_TRACING_ENABLED=0 (also requires OTEL_TRACING_ENABLED). */
export function clientTracingEnabled(): boolean {
  if (!tracingEnabled() || isOtelSink()) return false;
  return process.env.OTEL_CLIENT_TRACING_ENABLED !== "0";
}

/** Child span under parent (same trace id). */
export function childTraceContext(parent: TraceContext): TraceContext {
  return {
    traceId: parent.traceId,
    spanId: randomSpanId(),
    parentSpanId: parent.spanId,
    sampled: parent.sampled,
  };
}

/** Resolve parent from ALS or start a root; return child CLIENT context. */
export function resolveClientContext(): TraceContext {
  const parent = getTraceContext();
  if (parent) return childTraceContext(parent);
  return newRootTraceContext();
}

function errorAttrs(error: unknown): OtlpAttr[] {
  if (error == null) return [];
  const attrs: OtlpAttr[] = [];
  if (error instanceof Error) {
    attrs.push(stringAttr("error.type", error.name || "Error"));
    attrs.push(stringAttr("error.message", error.message));
  } else {
    attrs.push(stringAttr("error.type", typeof error));
    attrs.push(stringAttr("error.message", String(error)));
  }
  return attrs;
}

function numericAttribute(
  attributes: Record<string, string | number> | undefined,
  key: string,
): number | undefined {
  const raw = attributes?.[key];
  const value = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function inputStatusCode(input: ClientSpanInput): number | undefined {
  return (
    input.statusCode ??
    numericAttribute(input.attributes, "http.response.status_code") ??
    numericAttribute(input.attributes, "http.status_code")
  );
}

function responseStatusCode(value: unknown): number | undefined {
  if (typeof Response !== "undefined" && value instanceof Response) {
    return value.status;
  }
  if (value && typeof value === "object" && "response" in value) {
    const response = (value as { response?: unknown }).response;
    if (typeof Response !== "undefined" && response instanceof Response) {
      return response.status;
    }
  }
  return undefined;
}

function errorStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("status" in error)) return undefined;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" && Number.isFinite(status) ? status : undefined;
}

/** Fire-and-forget CLIENT span → ingest `/v1/traces` (kind 3). */
export function exportClientSpan(input: ClientSpanInput): void {
  if (!clientTracingEnabled()) return;
  const cfg = ingestConfig();
  if (!cfg) return;

  const statusCode = inputStatusCode(input);
  const attrs: OtlpAttr[] = [stringAttr("ingest.source", "service_trace")];
  if (input.attributes) {
    for (const [key, value] of Object.entries(input.attributes)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        attrs.push(numberAttr(key, value));
      } else if (value !== "" && value != null) {
        attrs.push(stringAttr(key, String(value)));
      }
    }
  }
  if (statusCode !== undefined && input.attributes?.["http.response.status_code"] === undefined) {
    attrs.push(intAttr("http.response.status_code", statusCode));
  }
  if (
    statusCode !== undefined &&
    statusCode >= 400 &&
    input.error === undefined &&
    input.attributes?.["error.type"] === undefined
  ) {
    attrs.push(stringAttr("error.type", String(statusCode)));
  }
  attrs.push(...errorAttrs(input.error));

  const span: Record<string, unknown> = {
    traceId: input.context.traceId,
    spanId: input.context.spanId,
    name: input.name,
    kind: 3,
    startTimeUnixNano: input.startNs.toString(),
    endTimeUnixNano: input.endNs.toString(),
    attributes: attrs,
  };
  const status = otlpSpanStatus("client", statusCode, input.error, input.failed);
  if (status) {
    span.status = status;
  }
  if (input.context.parentSpanId) {
    span.parentSpanId = input.context.parentSpanId;
  }

  const body = JSON.stringify({
    resourceSpans: [
      {
        resource: {
          attributes: resourceAttributes(input.service, "unknown"),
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

export interface WithClientSpanOptions {
  name: string;
  attributes?: Record<string, string | number>;
  service?: string;
}

export interface ClientFetchSpanOptions {
  name?: string;
  attributes?: Record<string, string | number>;
  service?: string;
}

/** Time fn and export a CLIENT span. fn may receive the CLIENT TraceContext. */
export async function withClientSpan<T>(
  opts: WithClientSpanOptions,
  fn: ((ctx: TraceContext) => Promise<T> | T) | (() => Promise<T> | T),
): Promise<T> {
  if (!clientTracingEnabled()) {
    return await (fn as () => Promise<T> | T)();
  }
  const context = resolveClientContext();
  const startedAt = performance.now();
  try {
    const result = await (fn as (ctx: TraceContext) => Promise<T> | T)(context);
    exportClientSpan({
      context,
      service: opts.service,
      name: opts.name,
      ...spanTimes(startedAt),
      attributes: opts.attributes,
      statusCode: responseStatusCode(result),
    });
    return result;
  } catch (error) {
    exportClientSpan({
      context,
      service: opts.service,
      name: opts.name,
      ...spanTimes(startedAt),
      attributes: opts.attributes,
      statusCode: errorStatusCode(error),
      error,
      failed: true,
    });
    throw error;
  }
}

/**
 * Fetch a trusted internal URL under a CLIENT span and propagate only the fresh
 * child W3C context. Caller-owned headers are copied before stale propagation
 * carriers are removed.
 */
export async function fetchWithClientSpan(
  target: string | URL,
  init: RequestInit = {},
  options: ClientFetchSpanOptions = {},
): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const url = new URL(target.toString());
  const headers = new Headers(init.headers);
  headers.delete("traceparent");
  headers.delete("tracestate");
  headers.delete("baggage");

  return withClientSpan(
    {
      name: options.name ?? `http.client ${method}`,
      service: options.service,
      attributes: {
        ...options.attributes,
        "http.request.method": method,
        "server.address": url.hostname,
      },
    },
    async (clientContext) => {
      if (clientContext) {
        headers.set("traceparent", formatTraceparent(clientContext));
      }
      return fetch(target, { ...init, headers });
    },
  );
}
