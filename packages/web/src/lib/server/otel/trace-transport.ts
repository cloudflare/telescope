import { recordTelemetryExport } from "./export-health.ts";

let inFlight = 0;

/** Bounded best-effort export; outages must not accumulate work in the API. */
export function sendTrace(url: string, init: RequestInit): void {
  if (inFlight >= 64) {
    recordTelemetryExport("traces", "dropped");
    return;
  }
  inFlight++;
  recordTelemetryExport("traces", "attempt");
  const timeout = AbortSignal.timeout(5_000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    void fetch(url, { ...init, signal, redirect: init.redirect ?? "error" })
      .then(async (response) => {
        recordTelemetryExport("traces", response.ok ? "success" : "failure");
        await response.body?.cancel();
      })
      .catch(() => recordTelemetryExport("traces", "failure"))
      .finally(() => {
        inFlight--;
      });
  } catch {
    inFlight--;
    recordTelemetryExport("traces", "failure");
  }
}
