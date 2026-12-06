import type { ReportCapture } from '../types.ts';

export type MetricsJson = NonNullable<ReportCapture['metrics']>;
export type NavigationTiming = NonNullable<MetricsJson['navigationTiming']>;

export interface TimingTick {
  field: string;
  sourceField: string;
  leftPct: number;
  msRel: number;
  lane: number;
  align: 'left' | 'right';
  group?: string;
  color?: string;
}

export interface TimingSpan {
  label: string;
  ms: number;
  leftPct: number;
  widthPct: number;
  color: string;
}

export interface TimingLegendItem {
  label: string;
  ms: number;
  color: string;
  secondary?: string;
  note?: string;
}

export interface TimestampRow {
  field: string;
  msRel: number;
  note: string;
}

export interface NavigationDiagram {
  totalMs: number;
  frTotalMs: number;
  base: number;
  frTicks: TimingTick[];
  pageTicks: TimingTick[];
  frSpans: TimingSpan[];
  pageSpans: TimingSpan[];
  frLegend: TimingLegendItem[];
  pageLegend: TimingLegendItem[];
  hasFuzzyDom: boolean;
  timestampRows: TimestampRow[];
}

const COLORS = {
  redirect: 'var(--chart-5)',
  dns: 'var(--chart-3)',
  tcp: 'var(--chart-2)',
  tls: 'var(--chart-4)',
  request: 'var(--chart-1)',
  response: 'var(--chart-3)',
  ttfb: 'var(--theme-warning)',
  dom: 'var(--chart-4)',
  load: 'var(--chart-2)',
};

/** Selects the same early-hints-aware TTFB timestamp used by Telescope Web. */
export function ttfbField(nav: NavigationTiming): string {
  return finite(nav.firstInterimResponseStart) && nav.firstInterimResponseStart > 0
    ? 'firstInterimResponseStart' : 'responseStart';
}

/** Converts recorded Navigation Timing fields into the two diagnostic tracks. */
export function navigationDiagram(nav: NavigationTiming): NavigationDiagram {
  const base = number(nav.fetchStart) ?? 0;
  const totalMs = Math.max((number(nav.loadEventEnd) ?? number(nav.duration) ?? 0) - base, 1);
  const selectedTtfb = ttfbField(nav);
  const firstRequestEnd = Math.max(base, ...[
    nav.redirectEnd, nav.domainLookupEnd, nav.connectEnd, nav.requestStart,
    nav[selectedTtfb as keyof NavigationTiming], nav.responseStart, nav.responseEnd,
  ].map(value => number(value) ?? base));
  const frTotalMs = Math.max(firstRequestEnd - base, 1);
  const pct = (value: number, rangeMs = totalMs) => Math.max(0, Math.min(100, ((value - base) / rangeMs) * 100));
  const relative = (value: number) => Math.round(value - base);
  const frSpans: TimingSpan[] = [];
  const pageSpans: TimingSpan[] = [];
  const frTicks: TimingTick[] = [];
  const pageTicks: TimingTick[] = [];
  let lane = 0;

  function span(list: TimingSpan[], label: string, start: unknown, finish: unknown, color: string) {
    if (!finite(start) || !finite(finish) || finish <= start) return;
    const rangeMs = list === frSpans ? frTotalMs : totalMs;
    const left = pct(start, rangeMs);
    list.push({ label, ms: Math.round(finish - start), leftPct: left,
      widthPct: Math.max(0, Math.min(100 - left, ((finish - start) / rangeMs) * 100)), color });
  }

  function tick(list: TimingTick[], sourceField: string, field = sourceField, group?: string, color?: string) {
    const value = nav[sourceField as keyof NavigationTiming];
    if (!finite(value) || value < 0 || (list === pageTicks && value <= 0)) return;
    const leftPct = pct(value, list === frTicks ? frTotalMs : totalMs);
    list.push({ field, sourceField, leftPct, msRel: relative(value), lane: lane++ % 4,
      align: leftPct > 75 ? 'right' : 'left', group, color });
  }

  const hasRedirect = finite(nav.redirectStart) && finite(nav.redirectEnd) && nav.redirectEnd > nav.redirectStart;
  const hasTls = finite(nav.secureConnectionStart) && nav.secureConnectionStart > 0;
  if (hasRedirect) span(frSpans, 'Redirect', nav.redirectStart, nav.redirectEnd, COLORS.redirect);
  span(frSpans, 'DNS', nav.domainLookupStart, nav.domainLookupEnd, COLORS.dns);
  span(frSpans, 'TCP', nav.connectStart, hasTls ? nav.secureConnectionStart : nav.connectEnd, COLORS.tcp);
  if (hasTls) span(frSpans, 'TLS', nav.secureConnectionStart, nav.connectEnd, COLORS.tls);
  span(frSpans, 'Request', nav.requestStart, nav.responseStart, COLORS.request);
  span(frSpans, 'Response', nav.responseStart, nav.responseEnd, COLORS.response);

  tick(frTicks, 'fetchStart');
  if (hasRedirect) { tick(frTicks, 'redirectStart', 'redirectStart', 'Redirect'); tick(frTicks, 'redirectEnd', 'redirectEnd', 'Redirect'); }
  tick(frTicks, 'domainLookupStart', 'domainLookupStart', 'DNS');
  tick(frTicks, 'domainLookupEnd', 'domainLookupEnd', 'DNS');
  tick(frTicks, 'connectStart', 'connectStart', 'TCP');
  if (hasTls) tick(frTicks, 'secureConnectionStart', 'secureConnectionStart', 'TLS');
  tick(frTicks, 'connectEnd', 'connectEnd', hasTls ? 'TLS' : 'TCP');
  tick(frTicks, 'requestStart', 'requestStart', 'Request');
  tick(frTicks, 'responseStart', 'responseStart', 'Response');
  tick(frTicks, 'responseEnd', 'responseEnd', 'Response');
  tick(frTicks, selectedTtfb, `TTFB (${selectedTtfb})`, 'TTFB', COLORS.ttfb);
  const selectedValue = nav[selectedTtfb as keyof NavigationTiming];
  const frLegend = frSpans.map(item => ({ label: item.label, ms: item.ms, color: item.color } as TimingLegendItem));
  if (finite(selectedValue)) frLegend.push({ label: 'TTFB', ms: relative(selectedValue), color: COLORS.ttfb, secondary: `via ${selectedTtfb}` });

  const domStart = number(nav.responseStart);
  const domEnd = number(nav.domContentLoadedEventStart);
  const domComplete = number(nav.domComplete);
  const fuzzyEnd = number(nav.responseEnd) ?? domStart;
  const hasDom = domStart !== undefined && domComplete !== undefined && domComplete > domStart && domEnd !== undefined;
  const fuzzyPct = hasDom && fuzzyEnd !== undefined && domComplete > fuzzyEnd
    ? ((fuzzyEnd - domStart) / (domComplete - domStart)) * 100 : 0;
  const hasFuzzyDom = fuzzyPct > 0;
  const domColor = hasFuzzyDom
    ? `linear-gradient(to right, transparent 0%, color-mix(in srgb, ${COLORS.dom} 45%, transparent) ${(fuzzyPct * 0.5).toFixed(1)}%, ${COLORS.dom} ${fuzzyPct.toFixed(1)}%, ${COLORS.dom} 100%)` : COLORS.dom;
  if (hasDom) {
    const leftPct = pct(domStart);
    pageSpans.push({ label: 'DCL (domContentLoadedEventStart)', ms: relative(domEnd), leftPct,
      widthPct: Math.max(0, Math.min(100 - leftPct, ((domEnd - domStart) / totalMs) * 100)), color: domColor });
  }
  span(pageSpans, 'Page Load (loadEventStart)', nav.loadEventStart, nav.loadEventEnd, COLORS.load);
  const loadSpan = pageSpans.find(item => item.label === 'Page Load (loadEventStart)');
  if (loadSpan) loadSpan.ms = relative(nav.loadEventStart);

  tick(pageTicks, 'domInteractive');
  tick(pageTicks, 'domContentLoadedEventStart', 'DCL (domContentLoadedEventStart)', 'DCL', COLORS.dom);
  tick(pageTicks, 'domContentLoadedEventEnd');
  tick(pageTicks, 'domComplete');
  tick(pageTicks, 'loadEventStart', 'Page Load (loadEventStart)', 'Page Load', COLORS.load);
  tick(pageTicks, 'loadEventEnd');
  const pageLegend: TimingLegendItem[] = [];
  if (hasDom) pageLegend.push({ label: 'DCL', ms: relative(domEnd), color: COLORS.dom, secondary: 'via domContentLoadedEventStart', note: hasFuzzyDom ? '*' : undefined });
  if (finite(nav.loadEventStart) && finite(nav.loadEventEnd)) pageLegend.push({ label: 'Page Load', ms: relative(nav.loadEventStart), color: COLORS.load, secondary: 'via loadEventStart' });

  const fields = ['fetchStart', 'redirectStart', 'redirectEnd', 'domainLookupStart', 'domainLookupEnd', 'connectStart',
    'secureConnectionStart', 'connectEnd', 'requestStart', selectedTtfb, ...(selectedTtfb !== 'responseStart' ? ['responseStart'] : []),
    'responseEnd', 'domInteractive', 'domContentLoadedEventStart', 'domContentLoadedEventEnd', 'domComplete', 'loadEventStart', 'loadEventEnd'];
  const timestampRows = [...new Set(fields)].flatMap(field => {
    const value = nav[field as keyof NavigationTiming];
    if (!finite(value) || value <= 0) return [];
    return [{ field, msRel: relative(value), note: field === selectedTtfb ? 'used for TTFB' : field === 'domContentLoadedEventStart' ? 'used for DCL' : field === 'loadEventStart' ? 'used for Page Load' : '' }];
  });
  return { totalMs, frTotalMs, base, frTicks, pageTicks, frSpans, pageSpans, frLegend, pageLegend, hasFuzzyDom, timestampRows };
}

/** Returns a finite recorded number without treating missing values as zero. */
export function number(value: unknown): number | undefined {
  return finite(value) ? value : undefined;
}

export function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Formats raw timing values without rounding submillisecond measurements away. */
export function timing(value: unknown): string {
  if (!finite(value)) return 'Unavailable';
  return `${Math.round(value * 10) / 10} ms`;
}

/** Preserves zero-byte measurements while distinguishing unavailable artifacts. */
export function transferSize(value: unknown): string {
  if (!finite(value)) return 'Unavailable';
  return value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(2)} MiB` : `${(value / 1024).toFixed(1)} KiB`;
}
