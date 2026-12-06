import type { TelescopeInsights } from '../../../../src/lib/host/telescope-insights.ts';
import type { TelescopeResult } from '../../../../src/lib/host/telescope-result.ts';
import { readTelescopeSummary } from '../../../../src/lib/host/telescope-summary.ts';

export type SampleInsightsState = 'completed' | 'unavailable' | 'cancelled' | 'missing';

/** Illustrative saved insights. No audit, provider lookup, or upload is performed. */
export function sampleInsights(state: SampleInsightsState = 'completed'): TelescopeInsights | undefined {
  if (state === 'missing') return;
  const completed = state === 'completed';
  return {
    lighthouse: {
      status: completed ? 'completed' : state,
      scope: 'starting-page', browser: 'chromium', preset: 'desktop', throttling: 'simulate',
      ...(completed ? {
        version: '13.6.0',
        scores: { performance: 0.48, accessibility: 0.88, 'best-practices': 1, seo: 0.96 },
        failedAuditCount: 6,
        findings: [
          { id: 'unused-javascript', title: 'Remove unused JavaScript' },
          { id: 'image-delivery-insight', title: 'Improve image delivery' },
          { id: 'font-display-insight', title: 'Keep text visible while webfonts load' },
          { id: 'color-contrast', title: 'Increase text contrast' },
          { id: 'image-alt', title: 'Add descriptive alternative text to images' },
          { id: 'meta-description', title: 'Add a useful meta description' },
        ],
      } : {}),
    },
    carbon: {
      status: completed ? 'ready' : 'unavailable',
      // SWD v4 / CO₂.js 0.19.0 perByte(449960, false), matching the sample HAR.
      gramsCO2e: completed ? 0.066684072 : null,
      transferBytes: completed ? 449960 : 291000,
      knownRequests: completed ? 10 : 7, totalRequests: 10,
      model: 'swd-v4', library: '@tgwf/co2@0.19.0',
      assumptions: 'global-average-grid; green-hosting-unverified; observed-transfer',
    },
  };
}

/** Attach demo insights only to explicit sample records in the gallery. */
export function withSampleInsights(result: TelescopeResult, state: SampleInsightsState = 'completed'): TelescopeResult {
  if (!result.sample) return result;
  const summary = result.summary ?? {
    version: 1, provenance: 'illustrative', scope: 'navigation', availability: 'ready',
    metrics: { ...result.metrics, domContentLoaded: result.metrics.fcp + Math.round(400 * result.metrics.load / 2480),
      requestCount: 10, networkFailureCount: 0, http4xxCount: 0, http5xxCount: 0,
      documentStatus: 200, documentTransferBytes: 18400, transferBytes: 449960, transferSizeCount: 10 },
    definitions: { cls: 'session-window', ttfb: 'navigation-to-response-start', load: 'navigation-to-load-end',
      transferBytes: 'har-observed-transfer' },
  };
  return { ...result, summary: readTelescopeSummary({ ...summary, insights: sampleInsights(state) }) };
}
