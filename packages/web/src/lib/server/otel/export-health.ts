export type TelemetrySignal = "metrics" | "traces";
export type ExportOutcome = "attempt" | "success" | "failure" | "dropped";

interface ExportHealth {
  attempts: number;
  successes: number;
  failures: number;
  dropped: number;
  lastSuccessUnixSeconds: number | null;
  startedAtUnixNano: string;
}

const signals = new Map<TelemetrySignal, ExportHealth>();

/** Local counters only: recording an exporter failure never exports recursively. */
export function recordTelemetryExport(signal: TelemetrySignal, outcome: ExportOutcome): void {
  let health = signals.get(signal);
  if (!health) {
    health = {
      attempts: 0,
      successes: 0,
      failures: 0,
      dropped: 0,
      lastSuccessUnixSeconds: null,
      startedAtUnixNano: (BigInt(Date.now()) * 1_000_000n).toString(),
    };
    signals.set(signal, health);
  }
  if (outcome === "attempt") health.attempts++;
  else if (outcome === "success") {
    health.successes++;
    health.lastSuccessUnixSeconds = Date.now() / 1000;
  } else if (outcome === "failure") health.failures++;
  else health.dropped++;
}

export function telemetryExportHealth(): Array<ExportHealth & { signal: TelemetrySignal }> {
  return [...signals.entries()].map(([signal, health]) => ({ signal, ...health }));
}
