import type { WebPageTestMetrics } from './telescope-webpagetest.ts';
import type { TelescopeCustomMetricValue } from './telescope-custom-metrics.ts';
import type { Har } from '@corridora/waterfall';

/**
 * Server timing entry from Performance API
 */
export interface ServerTiming {
  name: string;
  description?: string;
  duration: number;
}

/**
 * Navigation timing from Performance API
 * Extended with additional browser-specific fields
 */
export interface NavigationTiming {
  name: string;
  entryType: string;
  startTime: number;
  duration: number;
  // Core timing fields
  navigationStart?: number; // usually 0
  unloadEventStart: number;
  unloadEventEnd: number;
  redirectStart: number;
  redirectEnd: number;
  fetchStart: number;
  domainLookupStart: number;
  domainLookupEnd: number;
  connectStart: number;
  connectEnd: number;
  secureConnectionStart: number;
  requestStart: number;
  responseStart: number;
  responseEnd: number;
  domLoading?: number;
  domInteractive: number;
  domContentLoadedEventStart: number;
  domContentLoadedEventEnd: number;
  domComplete: number;
  loadEventStart: number;
  loadEventEnd: number;
  serverTiming?: ServerTiming[];
  // Extended browser fields
  initiatorType?: string;
  deliveryType?: string;
  nextHopProtocol?: string;
  renderBlockingStatus?: string;
  contentEncoding?: string;
  workerStart?: number;
  transferSize?: number;
  encodedBodySize?: number;
  decodedBodySize?: number;
  responseStatus?: number;
  type?: string;
  redirectCount?: number;
  activationStart?: number;
  // Chromium-specific timings
  firstInterimResponseStart?: number;
  finalResponseHeadersStart?: number;
}

/**
 * Paint timing entry from Performance API
 */
export interface PaintTiming {
  name: string;
  entryType: string;
  startTime: number;
  duration: number;
}

/**
 * User timing entry (mark or measure)
 */
export interface UserTiming {
  name: string;
  entryType: 'mark' | 'measure';
  startTime: number;
  duration: number;
}

/**
 * Bounding rectangle for LCP element
 */
export interface BoundingRect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * LCP element details
 */
export interface LCPElement {
  nodeName?: string;
  boundingRect?: BoundingRect;
  outerHTML?: string;
  src?: string;
  currentSrc?: string;
  'background-image'?: string;
  content?: string;
}

/**
 * Largest Contentful Paint event
 */
export interface LCPEvent {
  name?: string;
  entryType?: string;
  startTime: number;
  size: number;
  url?: string;
  id?: string;
  loadTime?: number;
  renderTime?: number;
  element?: LCPElement;
}

/**
 * Layout shift source rect
 */
export interface LayoutShiftSourceRect {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Layout shift source
 */
export interface LayoutShiftSource {
  previousRect: LayoutShiftSourceRect;
  currentRect: LayoutShiftSourceRect;
}

/**
 * Layout shift event from Performance API
 */
export interface LayoutShift {
  name?: string;
  entryType?: string;
  startTime: number;
  value: number;
  hadRecentInput?: boolean;
  lastInputTime?: number;
  sources?: LayoutShiftSource[];
}

/**
 * Structure of metrics.json from Telescope test results.
 * Matches the actual output written by testRunner.ts collectMetrics().
 */
export interface MetricsJson {
  navigationTiming?: NavigationTiming;
  paintTiming?: PaintTiming[];
  userTiming?: UserTiming[];
  largestContentfulPaint?: LCPEvent[];
  layoutShifts?: LayoutShift[];
}

// ── Navigation Timing diagram types ───────────────────────────────────────────

/**
 * A vertical tick mark in the Navigation Timing diagram.
 * `align` controls whether the label hangs to the right ('left') or left ('right') of the stem.
 */
export type DiagramTick = {
  field: string;
  leftPct: number;
  msRel: number;
  lane: number;
  align: 'left' | 'right';
  color?: string;
  group?: string;
};

/** A coloured horizontal bar segment in the First Request bar. */
export type DiagramSpan = {
  label: string;
  ms: number;
  leftPct: number;
  widthPct: number;
  color: string;
};

/** A coloured horizontal bar segment in the Page-scoped bar. */
export type DiagramPageSeg = {
  label: string;
  ms: number;
  leftPct: number;
  widthPct: number;
  bg: string; // may be a CSS gradient string
};

/** One item in the diagram legend. */
export type DiagramLegendItem = {
  label: string;
  ms: number;
  color: string;
  note?: string;
  secondary?: string;
};

/** All computed data needed to render the Navigation Timing diagram. */
export type NavTimingDiagram = {
  totalMs: number;
  frTicks: DiagramTick[];
  pageTicks: DiagramTick[];
  frSpans: DiagramSpan[];
  pageSegs: DiagramPageSeg[];
  frLegend: DiagramLegendItem[];
  pageLegend: DiagramLegendItem[];
  ttfbMarker: { leftPct: number; ms: number } | null;
  ttfbField: string;
  hasFuzzyDom: boolean;
  navTimestampRows: { field: string; msRel: number; note?: string }[];
};



/**
 * Resource timing entry from Performance API
 * Collected from resources.json in Telescope test results
 */
export interface ResourceTiming {
  name: string;
  entryType: string;
  startTime: number;
  duration: number;
  initiatorType: string;
  deliveryType?: string;
  nextHopProtocol?: string;
  renderBlockingStatus?: string;
  contentEncoding?: string;
  workerStart?: number;
  fetchStart: number;
  domainLookupStart: number;
  domainLookupEnd: number;
  connectStart: number;
  connectEnd: number;
  secureConnectionStart: number;
  requestStart: number;
  responseStart: number;
  responseEnd: number;
  transferSize: number;
  encodedBodySize: number;
  decodedBodySize: number;
  responseStatus?: number;
  serverTiming?: ServerTiming[];
}

/**
 * Enriched resource with computed fields for filtering
 */
export interface EnrichedResource extends ResourceTiming {
  fileType: string;
  statusCode: number;
  domain: string;
  protocol: string;
  isBlocking: boolean;
}

/**
 * File type breakdown statistics
 */
export interface TypeStats {
  count: number;
  transferSize: number;
  decodedSize: number;
}

export interface ConsoleLocation {
  url: string;
  lineNumber: number;
  columnNumber: number;
}

export interface ConsoleMessage {
  type: string;
  text: string;
  location: ConsoleLocation;
}

export interface ConfigJson {
  url: string;
  date: string;
  options: {
    url: string;
    browser?: string;
    headers?: Record<string, string>;
    cookies?: unknown;
    args?: string[];
    blockDomains?: string[];
    block?: string[];
    firefoxPrefs?: Record<string, string | number | boolean>;
    cpuThrottle?: number;
    connectionType?: string | false;
    width?: number;
    height?: number;
    frameRate?: number;
    disableJS?: boolean;
    debug?: boolean;
    auth?: unknown;
    timeout?: number;
    html?: boolean;
    openHtml?: boolean;
    list?: boolean;
    overrideHost?: Record<string, string>;
    zip?: boolean;
    uploadUrl?: string | null;
    dry?: boolean;
    userAgent?: string;
    agentExtra?: string;
    command?: string[];
    delay?: Record<string, number>;
    delayUsing?: string;
  };
  browserConfig: {
    engine: string;
    channel?: string;
    headless: boolean;
    viewport: { width: number; height: number };
    recordHar: { path: string };
    recordVideo: { dir: string; size: { width: number; height: number } };
    args?: string[];
    ignoreDefaultArgs?: string[];
    firefoxUserPrefs?: Record<string, string | number | boolean>;
    env?: Record<string, string>;
    javaScriptEnabled?: boolean;
    httpCredentials?: unknown;
    userAgent?: string;
  };
}


/** One measured journey step, with artifact paths relative to its saved result. */
export interface ScenarioStep {
  id: string;
  order: number;
  name: string;
  kind: 'navigation' | 'interaction';
  status: 'pending' | 'running' | 'passed' | 'failed' | 'skipped' | 'cancelled';
  artifactBase: string;
  metricScope: 'navigation' | 'interval';
  startingUrl?: string;
  endingUrl?: string;
  startOffsetMs?: number;
  durationMs?: number;
  documentTimeOrigin?: number;
  error?: string;
  artifacts?: Record<string, { path: string; size?: number; sha256?: string }>;
  media?: {
    status: 'available' | 'unavailable';
    reason?: string;
    videoPath?: string;
    frameRate?: number;
    frames?: Array<{ path: string; ms: number }>;
    alignment?: { method: 'color-calibration'; uncertaintyMs: number; videoStartMs: number };
  };
}

export interface ScenarioManifest {
  schemaVersion: 1;
  name?: string;
  status: string;
  startedAt: string;
  finishedAt?: string;
  durationMs: number;
  error?: string;
  coverStepId?: string;
  video?: { path: string; startOffsetMs?: number };
  steps: ScenarioStep[];
}

export interface FilmstripFrame {
  filename: string;
  ms: number;
  num?: number;
  src?: string;
}

/** Captured artifacts, never inferred from summary metrics for real results. */
export interface ReportArtifacts {
  customMetrics?: TelescopeCustomMetricValue[] | null;
  importedMetrics?: WebPageTestMetrics | null;
  metrics?: MetricsJson | null;
  har?: Har | null;
  resources?: ResourceTiming[] | null;
  console?: ConsoleMessage[] | null;
  config?: ConfigJson | null;
  screenshot?: string | null;
  frames?: FilmstripFrame[];
  video?: string | null;
  videoMime?: string;
  fullSessionVideo?: string | null;
  scenario?: ScenarioManifest | null;
  scenarioError?: string;
  steps?: Record<string, ReportArtifacts>;
  files?: string[];
  downloads?: { zip?: string | null; har?: string | null; fullHar?: string | null };
  warnings?: string[];
}

/** Browser-facing artifact source; names come from a trusted result manifest. */
export interface ReportArtifactSource {
  baseUrl: string;
  files: string[];
  /** Explicit capture media timing, safe to expose without privileged configuration. */
  mediaFrameRate?: number;
  zipUrl?: string;
  ratingUrl?: string;
}

export interface ReportCapture {
  customMetrics?: TelescopeCustomMetricValue[] | null;
  importedMetrics?: WebPageTestMetrics | null;
  metrics: MetricsJson | null;
  har: Har | null;
  rootHar: Har | null;
  resources: ResourceTiming[];
  console: ConsoleMessage[];
  config: ConfigJson | null;
  screenshot: string | null;
  frames: FilmstripFrame[];
  video: string | null;
  videoMime: string;
  fullSessionVideo: string | null;
  scenario: ScenarioManifest | null;
  step: ScenarioStep | null;
  artifactBase: string;
  url: string;
  sample: boolean;
  scenarioError: string;
  warnings: string[];
  downloads: { zip: string | null; har: string | null; fullHar: string | null };
}
