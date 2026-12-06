import type { ReportCapture } from './types.ts';

type RawResource = ReportCapture['resources'][number];
type HarEntry = NonNullable<ReportCapture['har']>['log']['entries'][number];

export interface ReportResource {
  id: string;
  sequence: number;
  url: string;
  type: string;
  status: number | null;
  domain: string;
  protocol: string;
  blocking: boolean;
  start: number;
  duration: number;
  transfer: number;
  encoded: number;
  decoded: number;
  raw: RawResource;
  har: HarEntry | null;
}

export interface ResourceBreakdown {
  type: string;
  count: number;
  transfer: number;
  decoded: number;
  transferMeasured: number;
  decodedMeasured: number;
}

export interface ChartDatum {
  label: string;
  value: number;
  percentage: string;
}

export interface ResourcePhase {
  label: string;
  duration: number;
  left: number;
  width: number;
  color: string;
}

/** Includes the navigation document in the same summaries as subresources. */
export function reportResources(capture: ReportCapture): ReportResource[] {
  const resources = [...capture.resources];
  const navigation = capture.metrics?.navigationTiming;
  if (navigation && !resources.some(resource => resource.entryType === 'navigation')) {
    resources.unshift({
      name: navigation.name || capture.url,
      entryType: 'navigation',
      initiatorType: 'navigation',
      startTime: navigation.startTime ?? 0,
      duration: navigation.duration,
      deliveryType: navigation.deliveryType,
      nextHopProtocol: navigation.nextHopProtocol,
      renderBlockingStatus: navigation.renderBlockingStatus,
      fetchStart: navigation.fetchStart,
      domainLookupStart: navigation.domainLookupStart,
      domainLookupEnd: navigation.domainLookupEnd,
      connectStart: navigation.connectStart,
      connectEnd: navigation.connectEnd,
      secureConnectionStart: navigation.secureConnectionStart,
      requestStart: navigation.requestStart,
      responseStart: navigation.responseStart,
      responseEnd: navigation.responseEnd,
      transferSize: navigation.transferSize ?? Number.NaN,
      encodedBodySize: navigation.encodedBodySize ?? Number.NaN,
      decodedBodySize: navigation.decodedBodySize ?? Number.NaN,
      responseStatus: navigation.responseStatus,
      serverTiming: navigation.serverTiming,
    });
  }
  const occurrences = new Map<string, number>();
  return resources.map((resource, index) => {
    const occurrence = occurrences.get(resource.name) ?? 0;
    occurrences.set(resource.name, occurrence + 1);
    const entries = capture.har?.log.entries.filter(entry => entry.request.url === resource.name) ?? [];
    const har = entries[occurrence] ?? entries[0] ?? null;
    const status = positive(resource.responseStatus) ?? positive(har?.response.status);
    return {
      id: `${index}-${resource.name}`,
      sequence: index + 1,
      url: resource.name,
      type: fileType(resource),
      status,
      domain: domain(resource.name),
      protocol: resource.nextHopProtocol || har?.response.httpVersion || 'unknown',
      blocking: resource.renderBlockingStatus === 'blocking',
      start: finite(resource.startTime),
      duration: measurement(resource.duration),
      transfer: measurement(resource.transferSize),
      encoded: measurement(resource.encodedBodySize),
      decoded: measurement(resource.decodedBodySize),
      raw: resource,
      har,
    };
  });
}

/** Matches Telescope's resource classification, retaining unusual initiator types. */
export function fileType(resource: RawResource): string {
  if (resource.initiatorType === 'navigation' || resource.entryType === 'navigation') return 'document';
  let path = resource.name.toLowerCase();
  try { path = new URL(resource.name).pathname.toLowerCase(); } catch { /* Inspect the original name. */ }
  if (/\.m?js(?:$|[?#])/.test(path)) return 'script';
  if (/\.css(?:$|[?#])/.test(path)) return 'stylesheet';
  if (/\.(?:jpe?g|png|gif|webp|avif|svg|ico)(?:$|[?#])/.test(path)) return 'image';
  if (/\.(?:woff2?|ttf|otf|eot)(?:$|[?#])/.test(path)) return 'font';
  if (/\.(?:webm|mp4|mov|m4v)(?:$|[?#])/.test(path)) return 'video';
  if (/\.json(?:$|[?#])/.test(path)) return 'fetch';
  if (['fetch', 'xmlhttprequest'].includes(resource.initiatorType)) return 'fetch';
  if (resource.initiatorType === 'img') return 'image';
  if (resource.initiatorType === 'link') return 'stylesheet';
  return resource.initiatorType || 'other';
}

export function resourceBreakdown(resources: ReportResource[]): ResourceBreakdown[] {
  const groups = new Map<string, ResourceBreakdown>();
  for (const resource of resources) {
    const group = groups.get(resource.type) ?? { type: resource.type, count: 0, transfer: 0, decoded: 0, transferMeasured: 0, decodedMeasured: 0 };
    group.count++;
    if (Number.isFinite(resource.transfer)) { group.transfer += resource.transfer; group.transferMeasured++; }
    if (Number.isFinite(resource.decoded)) { group.decoded += resource.decoded; group.decodedMeasured++; }
    groups.set(resource.type, group);
  }
  return [...groups.values()].sort((a, b) => b.transfer - a.transfer || a.type.localeCompare(b.type));
}

export function resourceDistribution(resources: ReportResource[], metric: 'count' | 'transfer' | 'decoded'): ChartDatum[] {
  return chartData(resourceBreakdown(resources).map(group => ({ label: group.type, value: group[metric] })));
}

export function protocolDistribution(capture: ReportCapture): ChartDatum[] {
  const versions = new Map<string, number>();
  for (const entry of capture.har?.log.entries ?? []) {
    const version = entry.response.httpVersion || 'unknown';
    const label = version.toLowerCase().replace('http/', 'h').replace('.0', '');
    versions.set(label, (versions.get(label) ?? 0) + 1);
  }
  return chartData([...versions].map(([label, value]) => ({ label, value })));
}

export function chartData(rows: { label: string; value: number }[]): ChartDatum[] {
  const total = rows.reduce((sum, row) => sum + Math.max(0, row.value), 0);
  return rows.map(row => ({ ...row, percentage: percentage(row.value, total) })).sort((a, b) => b.value - a.value);
}

export function percentage(value: number, total: number): string {
  if (!(total > 0) || !(value > 0)) return '0%';
  const percent = value / total * 100;
  return percent < 0.1 ? '<0.1%' : `${percent.toFixed(1)}%`;
}

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return 'Unavailable';
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / 1024 / 1024).toFixed(2)} MiB`;
}

export function formatDuration(value: number): string {
  if (!Number.isFinite(value) || value < 0) return 'Unavailable';
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${value.toFixed(value < 10 ? 2 : 0)} ms`;
}

/** Nonoverlapping timing intervals, positioned relative to the request start. */
export function resourcePhases(resource: ReportResource): ResourcePhase[] {
  const raw = resource.raw;
  const connectionEnd = raw.secureConnectionStart > raw.connectStart && raw.secureConnectionStart <= raw.connectEnd
    ? raw.secureConnectionStart : raw.connectEnd;
  const phases: [string, number, number, string][] = [
    ['DNS', raw.domainLookupStart, raw.domainLookupEnd, 'var(--chart-3)'],
    ['Connect', raw.connectStart, connectionEnd, 'var(--chart-callout)'],
    ['TLS', raw.secureConnectionStart, raw.connectEnd, 'var(--chart-4)'],
    ['Request / TTFB', raw.requestStart, raw.responseStart, 'var(--chart-2)'],
    ['Response', raw.responseStart, raw.responseEnd, 'var(--chart-1)'],
  ];
  const duration = Math.max(finite(resource.duration), finite(raw.responseEnd) - resource.start);
  if (!(duration > 0)) return [];
  return phases.filter(([, start, end]) => Number.isFinite(start) && Number.isFinite(end) && start >= resource.start && end > start && (start > 0 || resource.start === 0))
    .filter(([label, start]) => label !== 'TLS' || start > 0)
    .map(([label, start, end, color]) => ({ label, color, duration: end - start,
      left: Math.max(0, Math.min(100, (start - resource.start) / duration * 100)),
      width: Math.max(0, Math.min(100, (end - start) / duration * 100)),
    }));
}

export function resourceColor(type: string, index = 0): string {
  const colors: Record<string, string> = {
    document: 'var(--chart-1)', script: 'var(--chart-2)', stylesheet: 'var(--chart-4)',
    image: 'var(--chart-3)', font: 'var(--chart-5)', video: 'var(--chart-callout)', fetch: 'var(--link)',
  };
  return colors[type.toLowerCase()] ?? ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-callout)'][index % 6];
}

function domain(value: string): string {
  try { return new URL(value).hostname || 'unknown'; } catch { return 'unknown'; }
}

function finite(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function positive(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function measurement(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : Number.NaN;
}
