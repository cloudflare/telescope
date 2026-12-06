/** Convert the process's monotonic performance clock to OTLP Unix nanoseconds. */
export function unixTimeNanoseconds(time = performance.now()): bigint {
  const originMilliseconds = Math.trunc(performance.timeOrigin);
  const elapsedNanoseconds = Math.round((performance.timeOrigin - originMilliseconds + time) * 1e6);
  return BigInt(originMilliseconds) * 1_000_000n + BigInt(elapsedNanoseconds);
}

/** Preserve monotonic durations while exporting wall-clock timestamps. */
export function spanTimes(startedAt: number): { startNs: bigint; endNs: bigint } {
  return {
    startNs: unixTimeNanoseconds(startedAt),
    endNs: unixTimeNanoseconds(Math.max(startedAt, performance.now())),
  };
}
