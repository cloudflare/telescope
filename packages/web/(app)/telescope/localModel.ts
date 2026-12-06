import type { TelescopeResult } from './model.ts';
import type { ConfigJson } from './report/types.ts';
import { telescopeLocationHref } from '../../src/lib/location-paths.ts';

export interface LocalResultSummary {
  testId: string;
  url: string;
  name?: string;
  description?: string;
  browser?: string;
  date: string;
  status: string;
  hasScreenshot: boolean;
}

export interface LocalJob {
  id: string;
  name?: string;
  description?: string;
  createdAt: string;
  status: string;
  options: { url: string; browser?: string };
  testId?: string;
  error?: string;
}

export interface LocalResultDetail {
  summary: LocalResultSummary;
  config: ConfigJson | null;
  artifacts: Array<{ path: string; size: number }>;
}

export const localApi = '/cbt/local-api';
export const activeLocalStatuses = new Set(['queued', 'running', 'finalizing']);

/** Connects a real capture to the existing report renderer without sample metrics. */
export function localResult(detail: LocalResultDetail): TelescopeResult {
  const { summary, config } = detail;
  const base = `${localApi}/artifacts/${encodeURIComponent(summary.testId)}/`;
  const viewport = config?.browserConfig?.viewport;
  return {
    id: summary.testId, name: summary.name || summary.url, description: summary.description || '',
    url: summary.url, capturedAt: summary.date, browser: summary.browser || 'Unknown', browserVersion: '',
    agent: 'This server', viewport: viewport ? `${viewport.width} × ${viewport.height}` : 'Unavailable',
    network: String(config?.options?.connectionType || 'Unthrottled'), timeout: config?.options?.timeout ?? 30_000,
    advanced: {}, source: 'agent', sample: false,
    metrics: { lcp: NaN, cls: NaN, fcp: NaN, ttfb: NaN, load: NaN },
    screenshot: summary.hasScreenshot ? `${base}screenshot.png` : null,
    hasVideo: detail.artifacts.some(file => file.path.endsWith('.webm')),
    artifactSource: { baseUrl: base, files: detail.artifacts.map(file => file.path), zipUrl: `${localApi}/results/${encodeURIComponent(summary.testId)}/export` },
  };
}

/** Browser requests stay on the UI's authenticated same-origin API. */
export async function localRequest<T>(path: string, init: RequestInit = {}, locationBase = ''): Promise<T> {
  const response = await fetch(telescopeLocationHref(`${localApi}/${path}`, locationBase), { ...init, credentials: 'same-origin', cache: 'no-store' });
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value.error === 'string' ? value.error : 'The local workspace is unavailable.');
  return value as T;
}
