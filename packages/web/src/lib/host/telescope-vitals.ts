import type { TelescopeCaptureSummary, TelescopeLegacyMetrics, TelescopeSummaryMetrics } from './telescope-summary.ts';

export type TelescopeVitalName = 'lcp' | 'cls' | 'inp';
export type TelescopeVitalValues = Pick<TelescopeSummaryMetrics, TelescopeVitalName>;

/** Prefer indexed measurements; an explicitly missing value must stay missing. */
export function telescopeVitalValues(summary?: TelescopeCaptureSummary, legacy?: TelescopeLegacyMetrics): TelescopeVitalValues {
  return summary
    ? { lcp: summary.metrics.lcp, cls: summary.metrics.cls, inp: summary.metrics.inp }
    : { lcp: legacy?.lcp ?? null, cls: legacy?.cls ?? null, inp: null };
}
