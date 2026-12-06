import { AsyncLocalStorage } from "node:async_hooks";
import type { TraceContext } from "./context.ts";

const storage = new AsyncLocalStorage<TraceContext>();
const suppression = new AsyncLocalStorage<boolean>();

export function runWithoutTracing<T>(fn: () => T): T {
  return suppression.run(true, fn);
}

export function isTracingSuppressed(): boolean {
  return suppression.getStore() === true;
}

/** Run fn with TraceContext available to CLIENT span helpers. */
export function runWithTraceContext<T>(ctx: TraceContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/** Current request TraceContext when inside withHttpTracing / runWithTraceContext. */
export function getTraceContext(): TraceContext | undefined {
  return storage.getStore();
}
