/** Compact evidence summaries persisted with a verified capture, never raw page data. */
export interface TelescopeInsights {
  lighthouse?: {
    status: 'completed' | 'unavailable' | 'cancelled';
    version?: string;
    scope: 'starting-page';
    browser: 'chromium';
    preset: 'desktop';
    throttling: 'simulate';
    scores?: Partial<Record<'performance' | 'accessibility' | 'best-practices' | 'seo', number | null>>;
    failedAuditCount?: number;
    findings?: { id: string; title: string }[];
  };
  carbon?: {
    status: 'ready' | 'unavailable';
    gramsCO2e: number | null;
    transferBytes: number | null;
    knownRequests: number | null;
    totalRequests: number | null;
    model: 'swd-v4';
    library: '@tgwf/co2@0.19.0';
    assumptions: 'global-average-grid; green-hosting-unverified; observed-transfer';
  };
}

/** Keep rendered insight data bounded and independent of captured HTML. */
export function readTelescopeInsights(value: unknown): TelescopeInsights | undefined {
  const record = (input: unknown): input is Record<string, unknown> => !!input && typeof input === 'object' && !Array.isArray(input);
  if (!record(value)) return;
  const result: TelescopeInsights = {};
  const number = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  const carbon = value.carbon;
  if (record(carbon) && carbon.model === 'swd-v4' && carbon.library === '@tgwf/co2@0.19.0') {
    result.carbon = { status: carbon.status === 'ready' && number(carbon.gramsCO2e) !== null ? 'ready' : 'unavailable',
      gramsCO2e: number(carbon.gramsCO2e), transferBytes: number(carbon.transferBytes),
      knownRequests: number(carbon.knownRequests), totalRequests: number(carbon.totalRequests),
      model: 'swd-v4', library: '@tgwf/co2@0.19.0', assumptions: 'global-average-grid; green-hosting-unverified; observed-transfer' };
  }
  const audit = value.lighthouse;
  if (record(audit)) {
    const scores: NonNullable<TelescopeInsights['lighthouse']>['scores'] = {};
    for (const key of ['performance', 'accessibility', 'best-practices', 'seo'] as const) {
      const score = record(audit.scores) ? number(audit.scores[key]) : null;
      scores[key] = score !== null && score <= 1 ? score : null;
    }
    result.lighthouse = { status: audit.status === 'completed' ? 'completed' : audit.status === 'cancelled' ? 'cancelled' : 'unavailable',
      scope: 'starting-page', browser: 'chromium', preset: 'desktop', throttling: 'simulate', scores,
      version: typeof audit.version === 'string' && /^\d+\.\d+\.\d+$/.test(audit.version) ? audit.version : undefined,
      failedAuditCount: number(audit.failedAuditCount) ?? undefined,
      findings: Array.isArray(audit.findings) ? audit.findings.slice(0, 30).flatMap(item =>
        record(item) && typeof item.id === 'string' && /^[a-z0-9-]{1,100}$/.test(item.id)
        && typeof item.title === 'string' && item.title.length <= 200 ? [{ id: item.id, title: item.title }] : []) : [],
    };
  }
  return result;
}
