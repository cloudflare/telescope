import { randomBytes } from "node:crypto";

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  sampled: boolean;
}

const TRACEPARENT_RE = /^[\da-f]{2}-([\da-f]{32})-([\da-f]{16})-([\da-f]{2})$/i;

export function randomTraceId(): string {
  return randomBytes(16).toString("hex");
}

export function randomSpanId(): string {
  return randomBytes(8).toString("hex");
}

export function parseTraceparent(header: string | undefined | null): TraceContext | null {
  if (!header) {
    return null;
  }
  const match = TRACEPARENT_RE.exec(header.trim());
  if (!match) {
    return null;
  }
  const [, traceId, parentSpanId, flags] = match;
  return {
    traceId: traceId.toLowerCase(),
    spanId: randomSpanId(),
    parentSpanId: parentSpanId.toLowerCase(),
    sampled: (parseInt(flags, 16) & 0x01) === 0x01,
  };
}

export function formatTraceparent(
  ctx: Pick<TraceContext, "traceId" | "spanId" | "sampled">,
): string {
  const flags = ctx.sampled ? "01" : "00";
  return `00-${ctx.traceId}-${ctx.spanId}-${flags}`;
}

export function newRootTraceContext(): TraceContext {
  return {
    traceId: randomTraceId(),
    spanId: randomSpanId(),
    sampled: true,
  };
}

export function resolveTraceContext(traceparent: string | undefined | null): TraceContext {
  return parseTraceparent(traceparent) ?? newRootTraceContext();
}
