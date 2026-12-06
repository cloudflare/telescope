import { readTelescopeInsights, type TelescopeInsights } from './telescope-insights.ts';
export interface TelescopeLegacyMetrics {
  lcp: number | null;
  cls: number | null;
  fcp: number | null;
  ttfb: number | null;
  load: number | null;
}

const metricKeys = ['lcp', 'cls', 'fcp', 'ttfb', 'load', 'domContentLoaded', 'inp', 'tbt', 'speedIndex', 'actionDuration',
  'documentStatus', 'requestCount', 'networkFailureCount', 'http4xxCount', 'http5xxCount', 'documentTransferBytes', 'transferBytes', 'transferSizeCount'] as const;

export type TelescopeSummaryMetrics = Record<(typeof metricKeys)[number], number | null>;
export type TelescopeSummaryProvenance = 'native' | 'browser-import' | 'illustrative' | 'webpagetest';
export type TelescopeMetricUnit = 'ms' | 'bytes' | 'score' | 'count';

export interface TelescopeCaptureSummary {
  insights?: TelescopeInsights;
  version: 1;
  provenance: TelescopeSummaryProvenance;
  scope: 'navigation' | 'interaction';
  availability: 'ready' | 'partial' | 'unavailable';
  metrics: TelescopeSummaryMetrics;
  definitions: {
    cls: 'session-window' | 'imported-unspecified';
    ttfb: 'navigation-to-response-start' | 'imported-unspecified';
    load: 'navigation-to-load-end' | 'imported-unspecified';
    transferBytes: 'har-observed-transfer' | 'wpt-reported-transfer';
  };
}

const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const measurement = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

/** Accept only public, versioned measurements and preserve numeric zero. */
export function readTelescopeSummary(value: unknown): TelescopeCaptureSummary | undefined {
  if (!record(value) || value.version !== 1 || !record(value.metrics) || !record(value.definitions)) return;
  const { scope, provenance, availability, metrics, definitions } = value;
  if (scope !== 'navigation' && scope !== 'interaction' ||
      provenance !== 'native' && provenance !== 'browser-import' && provenance !== 'illustrative' && provenance !== 'webpagetest' ||
      availability !== 'ready' && availability !== 'partial' && availability !== 'unavailable') return;
  const { cls, ttfb, load, transferBytes } = definitions;
  if (cls !== 'session-window' && cls !== 'imported-unspecified' ||
      ttfb !== 'navigation-to-response-start' && ttfb !== 'imported-unspecified' ||
      load !== 'navigation-to-load-end' && load !== 'imported-unspecified' || transferBytes !== 'har-observed-transfer' && transferBytes !== 'wpt-reported-transfer') return;

  return { version: 1, scope, provenance, availability,
    ...(value.insights ? { insights: readTelescopeInsights(value.insights) } : {}),
    metrics: Object.fromEntries(metricKeys.map(key => [key, measurement(metrics[key])])) as TelescopeSummaryMetrics,
    definitions: { cls, ttfb, load, transferBytes },
  };
}

export function formatTelescopeMetric(value: unknown, unit: TelescopeMetricUnit = 'ms'): string {
  const measured = measurement(value);
  if (measured === null) return 'Unavailable';
  switch (unit) {
    case 'score': return measured.toFixed(3);
    case 'count': return new Intl.NumberFormat('en-US').format(measured);
    case 'bytes': return measured >= 1024 ** 2 ? `${(measured / 1024 ** 2).toFixed(2)} MiB`
      : measured >= 1024 ? `${(measured / 1024).toFixed(1)} KiB` : `${measured} B`;
    case 'ms': return measured >= 1000 ? `${(measured / 1000).toFixed(2)} s` : `${Math.round(measured)} ms`;
  }
}

export function telescopeSummaryProvenanceLabel(provenance: TelescopeSummaryProvenance): string {
  switch (provenance) {
    case 'native': return 'Telescope capture';
    case 'webpagetest': return 'WebPageTest import';
    case 'browser-import': return 'Browser import';
    case 'illustrative': return 'Illustrative';
  }
}
