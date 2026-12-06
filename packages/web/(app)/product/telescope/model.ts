import type { Har } from '@corridora/waterfall';
import type { Tone } from '@corridora/design-system/types.ts';

import type { CaptureMetrics, TelescopeResult } from '../../../src/lib/host/telescope-result.ts';
import { readTelescopeSummary } from '../../../src/lib/host/telescope-summary.ts';
import { withSampleInsights } from './report/insight-fixtures.ts';
export type { CaptureMetrics, TelescopeResult } from '../../../src/lib/host/telescope-result.ts';

export interface TelescopeResource {
  id: string;
  url: string;
  type: string;
  domain: string;
  status: number;
  protocol: string;
  transfer: number;
  decoded: number;
  start: number;
  duration: number;
  blocking: boolean;
}

export interface TelescopeAgent {
  id: string;
  name: string;
  platform: string;
  location: string;
  state: 'active' | 'draining' | 'revoked';
  online: boolean;
  browsers: string[];
  lastSeen: string;
}

export interface TelescopeJob {
  id: string;
  name: string;
  url: string;
  agentId: string;
  browser: string;
  createdAt: string;
  state: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  delivery: 'waiting' | 'stored' | 'failed';
  resultId: string | null;
  timeout: number;
  device: string;
  description: string;
  advanced: Record<string, unknown>;
  attempts: number;
}

export interface TelescopeDelivery {
  id: string;
  resultId: string;
  destination: string;
  state: 'pending' | 'sending' | 'accepted' | 'failed' | 'paused' | 'cancelled';
  attempts: number;
  updatedAt: string;
  error: string;
  history: { at: string; outcome: string }[];
}

export const browserOptions = ['Chrome', 'Firefox', 'Safari', 'Edge', 'Chrome Beta', 'Chrome Canary'];
export const sampleResultId = 'sample-storefront-chrome';
export const reportTabs = [
  { id: 'summary', label: 'Summary' },
  { id: 'insights', label: 'Insights' },
  { id: 'metrics', label: 'All Metrics' },
  { id: 'waterfall', label: 'Waterfall' },
  { id: 'filmstrip', label: 'Filmstrip & Video' },
  { id: 'resources', label: 'Resources' },
  { id: 'bottlenecks', label: 'Bottlenecks' },
  { id: 'console', label: 'Console' },
  { id: 'configuration', label: 'Configuration' },
];

export function seedResults(): TelescopeResult[] {
  const base: TelescopeResult = {
    id: sampleResultId, name: 'Storefront · Chrome',
    description: 'Homepage performance on a desktop connection.',
    url: 'https://shop.example.com/', capturedAt: '2026-11-19T08:42:00Z',
    browser: 'Chrome', browserVersion: '142.0.7444.60', agent: 'Telescope', location: 'Europe',
    viewport: '1440 × 900', network: 'Unthrottled', timeout: 60, advanced: {}, source: 'agent',
    metrics: { lcp: 1840, cls: 0.032, fcp: 920, ttfb: 186, load: 2480 },
    screenshot: '/cbt/sample-page.svg', hasVideo: false, sample: true,
  };
  const importedMetrics = { lcp: 2040, cls: 0, fcp: 980, ttfb: 192, load: 2640 };
  const importedSummary = readTelescopeSummary({ version: 1, provenance: 'illustrative', scope: 'navigation', availability: 'partial',
    metrics: { ...importedMetrics, domContentLoaded: 1660, requestCount: 14, networkFailureCount: 0, http4xxCount: 1, http5xxCount: 0, documentStatus: 200 },
    definitions: { cls: 'imported-unspecified', ttfb: 'imported-unspecified', load: 'imported-unspecified', transferBytes: 'har-observed-transfer' } });
  const results: TelescopeResult[] = [
    base,
    { ...base, id: 'sample-storefront-firefox', name: 'Storefront · Firefox', browser: 'Firefox', browserVersion: '144.0', capturedAt: '2026-11-19T08:36:00Z', metrics: { lcp: 2280, cls: 0.041, fcp: 1040, ttfb: 204, load: 2860 } },
    { ...base, id: 'sample-storefront-safari', name: 'Storefront · Safari', browser: 'Safari', browserVersion: '26.0', viewport: '390 × 844', network: '4G', capturedAt: '2026-11-18T16:12:00Z', metrics: { lcp: 3120, cls: 0.083, fcp: 1460, ttfb: 328, load: 3950 } },
    { ...base, id: 'sample-imported-result', name: 'Storefront · imported capture', description: 'A saved result imported from the Telescope CLI.', source: 'upload', browser: 'Edge', browserVersion: '142.0', capturedAt: '2026-11-18T14:28:00Z', screenshot: null, metrics: importedMetrics, summary: importedSummary },
  ];
  return results.map((result, index) => withSampleInsights(result,
    index === 2 ? 'unavailable' : index === 3 ? 'missing' : 'completed'));
}

export function seedAgents(): TelescopeAgent[] {
  return [
    { id: 'ams-desktop', name: 'Amsterdam desktop', platform: 'Linux · x64', location: 'Amsterdam, NL', state: 'active', online: true, browsers: ['Chrome', 'Firefox', 'Edge', 'Chrome Beta', 'Chrome Canary'], lastSeen: '2026-11-19T08:44:00Z' },
    { id: 'london-mac', name: 'London Mac', platform: 'macOS · arm64', location: 'London, UK', state: 'active', online: true, browsers: ['Chrome', 'Firefox', 'Safari'], lastSeen: '2026-11-19T08:43:00Z' },
    { id: 'frankfurt', name: 'Frankfurt runner', platform: 'Linux · x64', location: 'Frankfurt, DE', state: 'draining', online: false, browsers: ['Chrome', 'Firefox'], lastSeen: '2026-11-18T17:10:00Z' },
  ];
}

export function seedJobs(): TelescopeJob[] {
  return [
    { id: 'sample-run-chrome', name: 'Storefront · Chrome', url: 'https://shop.example.com/', agentId: 'ams-desktop', browser: 'Chrome', createdAt: '2026-11-19T08:41:00Z', state: 'completed', delivery: 'stored', resultId: sampleResultId, timeout: 60, device: 'Desktop', description: 'Homepage performance on a desktop connection.', advanced: {}, attempts: 1 },
    { id: 'sample-run-queued', name: 'Storefront · follow-up', url: 'https://shop.example.com/', agentId: 'london-mac', browser: 'Safari', createdAt: '2026-11-19T08:44:00Z', state: 'queued', delivery: 'waiting', resultId: null, timeout: 60, device: 'Desktop', description: '', advanced: {}, attempts: 0 },
  ];
}

export function seedDeliveries(): TelescopeDelivery[] {
  return [
    { id: 'delivery-1', resultId: 'sample-imported-result', destination: 'Team archive', state: 'accepted', attempts: 1, updatedAt: '2026-11-18T14:29:00Z', error: '', history: [{ at: '2026-11-18T14:29:00Z', outcome: 'Accepted · HTTP 202. Remote storage is not confirmed.' }] },
    { id: 'delivery-2', resultId: sampleResultId, destination: 'Team archive', state: 'failed', attempts: 2, updatedAt: '2026-11-19T08:43:00Z', error: 'The destination timed out.', history: [{ at: '2026-11-19T08:42:00Z', outcome: 'Attempt 1 · destination timed out' }, { at: '2026-11-19T08:43:00Z', outcome: 'Attempt 2 · destination timed out' }] },
  ];
}

export function resourcesFor(result: TelescopeResult): TelescopeResource[] {
  const scale = result.metrics.load / 2480;
  const definitions: [string, string, number, number, number, boolean][] = [
    ['/', 'Document', 18400, 0, 242, false],
    ['/assets/styles.css', 'Stylesheet', 12600, 248, 168, true],
    ['/assets/storefront.js', 'Script', 86400, 256, 386, true],
    ['/assets/inter-latin.woff2', 'Font', 28400, 420, 210, false],
    ['/assets/collection.webp', 'Image', 174000, 448, 1110, false],
    ['/assets/chair.webp', 'Image', 62600, 510, 488, false],
    ['/assets/lamp.webp', 'Image', 48300, 518, 426, false],
    ['/api/products', 'Fetch', 4200, 650, 294, false],
    ['/assets/analytics.js', 'Script', 14200, 960, 310, false],
    ['/favicon.svg', 'Image', 860, 1800, 680, false],
  ];
  return definitions.map(([path, type, transfer, start, duration, blocking], index) => ({
    id: String(index + 1), url: new URL(path, result.url).href,
    domain: new URL(result.url).hostname, type, status: 200, protocol: 'h2',
    transfer, decoded: type === 'Script' || type === 'Stylesheet' ? transfer * 3 : transfer,
    start: Math.round(start * scale), duration: index === 0 ? result.metrics.ttfb + 56 : Math.round(duration * scale), blocking,
  }));
}

export function harFor(result: TelescopeResult): Har {
  return { log: { version: '1.2', creator: { name: 'Telescope design preview', version: '1.0' },
    pages: [{ startedDateTime: result.capturedAt, id: result.id, title: result.name,
      pageTimings: { onContentLoad: result.metrics.fcp + 400, onLoad: result.metrics.load, _lcp: result.metrics.lcp } }],
    entries: resourcesFor(result).map(resource => ({
      pageref: result.id, startedDateTime: new Date(new Date(result.capturedAt).getTime() + resource.start).toISOString(),
      time: resource.duration,
      request: { method: 'GET', url: resource.url, httpVersion: 'HTTP/2', cookies: [], headers: [], queryString: [], headersSize: -1, bodySize: 0 },
      response: { status: resource.status, statusText: 'OK', httpVersion: 'HTTP/2', cookies: [], headers: [{ name: 'content-type', value: mimeType(resource.type) }],
        content: { size: resource.decoded, mimeType: mimeType(resource.type) }, redirectURL: '', headersSize: -1, bodySize: resource.transfer, _transferSize: resource.transfer },
      cache: {}, timings: { blocked: 0, dns: -1, connect: -1, ssl: -1, send: 1, wait: resource.type === 'Document' ? result.metrics.ttfb : Math.round(resource.duration * 0.6), receive: resource.duration - (resource.type === 'Document' ? result.metrics.ttfb : Math.round(resource.duration * 0.6)) - 1 },
      _resourceType: resource.type.toLowerCase(),
    })),
  } };
}

function mimeType(type: string): string {
  return ({ Document: 'text/html', Stylesheet: 'text/css', Script: 'application/javascript', Image: 'image/webp', Font: 'font/woff2', Fetch: 'application/json' } as Record<string, string>)[type] ?? 'application/octet-stream';
}

export function bytes(value: number): string {
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MiB`;
  return `${(value / 1024).toFixed(1)} KiB`;
}

export function milliseconds(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

export function dateTime(value: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Amsterdam' }).format(new Date(value));
}

export function statusTone(state: string): Tone {
  if (['completed', 'stored', 'active', 'accepted', 'online'].includes(state)) return 'good';
  if (['failed', 'revoked', 'cancelled'].includes(state)) return 'critical';
  if (['queued', 'draining', 'paused', 'pending', 'offline', 'waiting'].includes(state)) return 'warning';
  return 'info';
}

export function resultHref(id: string, tab = 'summary'): string {
  return `/cbt/results/${encodeURIComponent(id)}${tab === 'summary' ? '' : `?tab=${encodeURIComponent(tab)}`}`;
}

export function configurationFor(result: TelescopeResult): Record<string, unknown> {
  return { url: result.url, browser: browserKey(result.browser), viewport: result.viewport,
    network: result.network, timeout: result.timeout, advanced: result.advanced, screenshot: !!result.screenshot, video: result.hasVideo, har: true,
    capture: 'Illustrative design preview', timezone: 'Europe/Amsterdam' };
}

export function browserKey(browser: string): string {
  return browser === 'Chrome Canary' ? 'canary' : browser.toLowerCase().replaceAll(' ', '-');
}

export function downloadFile(name: string, data: string | Blob, type = 'application/json'): void {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
