/**
 * Central type definitions for Telescope
 * All shared types are defined here and exported for use across the codebase
 */

import type { BrowserContext, HTTPCredentials, Page } from 'playwright';
import type { DelayMethod } from './delay.js';

// ============================================================================
// Cookie Types
// ============================================================================

/**
 * Cookie type extracted from Playwright's BrowserContext
 */
export type Cookie = Parameters<BrowserContext['addCookies']>[0][number];

// ============================================================================
// Network Types
// ============================================================================

/**
 * Available connection types for network throttling
 */
export type ConnectionType =
  '3g' | '3gfast' | '3gslow' | '2g' | 'cable' | 'dsl' | '4g' | 'fios' | false;

/**
 * Network profile configuration for throttling
 */
export interface NetworkProfile {
  down: number;
  up: number;
  rtt: number;
}

/**
 * Map of connection types to their network profiles
 */
export type NetworkTypes = Record<
  Exclude<ConnectionType, false>,
  NetworkProfile
>;

// ============================================================================
// Browser Types
// ============================================================================

/**
 * Supported browser names
 */
export type BrowserName =
  | 'chrome'
  | 'chrome-beta'
  | 'chromium'
  | 'canary'
  | 'firefox'
  | 'safari'
  | 'edge';

/**
 * Playwright browser engines
 */
export type PlaywrightEngine = 'chromium' | 'webkit' | 'firefox';

/**
 * Browser channel for Chromium-based browsers
 */
export type BrowserChannel =
  'chrome' | 'chrome-beta' | 'chrome-canary' | 'chromium' | 'msedge';

/**
 * Base browser configuration
 */
export interface BaseBrowserConfig {
  engine: PlaywrightEngine;
  headless: boolean;
}

/**
 * Chromium-specific browser configuration
 */
export interface ChromiumBrowserConfig extends BaseBrowserConfig {
  engine: 'chromium';
  channel: BrowserChannel;
  flags: boolean;
  args: string[];
}

/**
 * Firefox-specific browser configuration
 */
export interface FirefoxBrowserConfig extends BaseBrowserConfig {
  engine: 'firefox';
  firefoxUserPrefs: Record<string, string | number | boolean>;
  mozLog: boolean;
}

/**
 * WebKit-specific browser configuration
 */
export interface WebKitBrowserConfig extends BaseBrowserConfig {
  engine: 'webkit';
}

/**
 * Union of all browser configurations
 */
export type BrowserConfigEntry =
  ChromiumBrowserConfig | FirefoxBrowserConfig | WebKitBrowserConfig;

/**
 * Full browser configuration with all runtime options
 */
export interface BrowserConfigOptions {
  engine: PlaywrightEngine;
  channel?: BrowserChannel;
  headless: boolean;
  viewport: { width: number; height: number };
  recordHar: { path: string };
  recordVideo: { dir: string; size: { width: number; height: number } };
  args?: string[];
  ignoreDefaultArgs?: string[];
  firefoxUserPrefs?: Record<string, string | number | boolean>;
  env?: Record<string, string>;
  javaScriptEnabled?: boolean;
  httpCredentials?: HTTPCredentials;
  logger?: {
    isEnabled: (name: string, severity: string) => boolean;
    log: (name: string, severity: string, message: string) => void;
  };
  userAgent?: string;
  deviceScaleFactor?: number;
  isMobile?: boolean;
  hasTouch?: boolean;
}

/**
 * Simplified browser configuration
 */
export type SimplifiedBrowserConfigOptions = Omit<
  BrowserConfigOptions,
  | 'httpCredentials'
  | 'javaScriptEnabled'
  | 'logger'
  | 'recordHar'
  | 'recordVideo'
  | 'userAgent'
>;

// ============================================================================
// Launch Options
// ============================================================================

/**
 * Options for launching a test (CLI and programmatic API)
 */
export interface LaunchOptions {
  url: string;
  /** Server-generated execution identity; never a capture-directory identity. */
  managedContext?: { testId: string; run: number };
  parameters?: Record<string, TelescopeParameter>;
  customMetrics?: TelescopeCustomMetric[];
  /** Persistent output root, resolved against the caller's working directory. */
  resultsDir?: string;
  /** Override the environment-derived browser display setting. */
  headless?: boolean;
  /** Service-enforced target/resource host policy; not a public CLI override. */
  allowedHosts?: string[];
  /** Cancels browser execution while preserving available output. */
  signal?: AbortSignal;
  /** Receives lifecycle updates; never serialized into captured configuration. */
  onProgress?: (progress: RunProgress) => void;
  /** Trusted local ESM module path or in-process script definition. */
  script?: string | TestScript;
  /** Bounded navigation and browser interactions executed as a measured journey. */
  scriptSteps?: DeclarativeScriptStep[];
  /** Replays the view in the same browser context with its cache and session. */
  repeatView?: boolean;
  scriptTimeout?: number;
  baseline?: boolean;
  /** Separate desktop Lighthouse audit of the starting URL. */
  lighthouse?: boolean;
  browser?: BrowserName;
  headers?: Record<string, string>;
  cookies?: Cookie | Cookie[];
  args?: string[];
  blockDomains?: string[];
  block?: string[];
  firefoxPrefs?: Record<string, string | number | boolean>;
  cpuThrottle?: number;
  connectionType?: ConnectionType;
  width?: number;
  height?: number;
  frameRate?: number;
  disableJS?: boolean;
  debug?: boolean;
  auth?: HTTPCredentials | false;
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
  delayUsing?: DelayMethod;
  device?: CustomDeviceDescriptor;
  /** Original named descriptor retained for reusable UI definitions. */
  deviceName?: string;
}

/**
 * Default options type (subset of LaunchOptions that have defaults)
 */
export interface DefaultOptions {
  resultsDir: string;
  baseline: boolean;
  browser: BrowserName;
  width?: number;
  height?: number;
  frameRate: number;
  timeout: number;
  blockDomains: string[];
  block: string[];
  disableJS: boolean;
  debug: boolean;
  html: boolean;
  openHtml: boolean;
  list: boolean;
  overrideHost: Record<string, string>;
  connectionType: ConnectionType;
  auth: HTTPCredentials | false;
  zip: boolean;
  uploadUrl: string | null;
  dry: boolean;
  delay: Record<string, number>;
  delayUsing: DelayMethod;
  device?: CustomDeviceDescriptor;
}

// ============================================================================
// Test Results
// ============================================================================

/**
 * Successful test result
 */
export interface SuccessfulTestResult {
  success: true;
  testId: string;
  resultsPath: string;
  dry?: boolean;
}

/**
 * Failed test result
 */
export interface FailedTestResult {
  success: false;
  error: string;
  testId?: string;
  resultsPath?: string;
}

/** Browser execution phases, independent from delivery and display policy. */
export type RunPhase =
  | 'validating'
  | 'launching'
  | 'running'
  | 'capturing'
  | 'finalizing'
  | 'complete';

/** A lifecycle event emitted by an executing capture. */
export interface RunProgress {
  testId: string;
  resultsPath: string;
  phase: RunPhase;
  timestamp: string;
}

/** Capture outcomes; storage publication and network delivery are separate. */
export type RunStatus =
  'running' | 'passed' | 'failed' | 'cancelled' | 'interrupted' | 'dry';

/** Integrity information for an artifact relative to its capture directory. */
export interface ArtifactDescriptor {
  size: number;
  sha256: string;
}

/** Versioned portable capture identity and outcome in result.json. */
export interface ResultManifest {
  schemaVersion: 1;
  testId: string;
  status: RunStatus;
  startedAt: string;
  finishedAt?: string;
  error?: string;
  artifacts: Record<string, ArtifactDescriptor>;
}

/** Options for the installed, filesystem-backed local workspace. */
export interface LocalServerOptions {
  host?: string;
  port?: number;
  resultsDir?: string;
  open?: boolean;
}

/** Outbound remote agent configuration; targets are explicitly allowlisted. */
export interface AgentOptions {
  controller: string;
  tokenFile: string;
  spoolDir?: string;
  name?: string;
  pollInterval?: number;
  allowHosts?: string[];
  signal?: AbortSignal;
  /** Explicit development exception for a private HTTP controller endpoint. */
  allowInsecureHttp?: boolean;
}

/** Portable identity for legacy archives without a capture manifest. */
export interface IdentityManifest {
  schemaVersion: 1;
  testId: string;
}

/** Outgoing forwarding state is independent of a capture's outcome. */
export type ForwardingState =
  | 'awaiting_local_commit'
  | 'waiting_review'
  | 'pending'
  | 'sending'
  | 'retrying'
  | 'paused'
  | 'accepted'
  | 'blocked'
  | 'expired'
  | 'failed'
  | 'cancelled';

export interface ForwardMetadata {
  source: string;
  name?: string;
  description?: string;
  filename?: string;
}

/** Remote acknowledgment, without assuming HTTP acceptance proves durable storage. */
export interface ForwardingReceipt {
  status: number;
  accepted: true;
  durableStorageConfirmed: boolean;
  remoteTestId?: string;
  remoteResultUrl?: string;
}

/** Secret-free forwarding status exposed through an authorized local UI. */
export interface ForwardingDelivery {
  deliveryId: string;
  testId: string;
  destinationLabel: string;
  state: ForwardingState;
  attemptCount: number;
  createdAt: string;
  updatedAt: string;
  nextAttemptAt: string | null;
  sourceExpiresAt: string;
  lastStatus: number | null;
  error: string | null;
  receipt: ForwardingReceipt | null;
  retryAvailable: boolean;
  cancellationRequested: boolean;
}

/** Values supplied to trusted, local Playwright step callbacks. */
export interface ScriptContext {
  page: Page;
  context: BrowserContext;
  url: string;
}

export type ScriptStepKind = 'navigation' | 'interaction';

export type DeclarativeScriptStep =
  | { type: 'navigate'; url: string }
  | { type: 'click' | 'wait'; selector: string };

/** One measured action, with explicit browser readiness defined by its callback. */
export interface ScriptStep {
  name: string;
  kind: ScriptStepKind;
  timeout?: number;
  run: (context: ScriptContext) => Promise<void>;
}

/** A trusted script can perform unmeasured setup before its known steps. */
export interface TestScript {
  name?: string;
  setup?: (context: ScriptContext) => Promise<void>;
  steps: ScriptStep[];
}

export type ScenarioStepStatus =
  'pending' | 'running' | 'passed' | 'failed' | 'skipped' | 'cancelled';

/** Step-relative media with a measured alignment to the session recording. */
export interface ScenarioStepMedia {
  status: 'available' | 'unavailable';
  reason?: string;
  videoPath?: string;
  frameRate?: number;
  frames?: Array<{ path: string; ms: number }>;
  alignment?: {
    method: 'color-calibration';
    uncertaintyMs: number;
    videoStartMs: number;
  };
}

/** Serializable outcome for an individual measured interval. */
export interface ScenarioStepResult {
  id: string;
  order: number;
  name: string;
  kind: ScriptStepKind;
  status: ScenarioStepStatus;
  artifactBase: string;
  metricScope: 'navigation' | 'interval';
  startingUrl?: string;
  endingUrl?: string;
  startOffsetMs?: number;
  durationMs?: number;
  documentTimeOrigin?: number;
  error?: string;
  artifacts?: Record<string, ArtifactDescriptor>;
  media?: ScenarioStepMedia;
}

/** Shared multi-step artifact contract, independent of execution transport. */
export interface ScenarioManifest {
  schemaVersion: 1;
  name?: string;
  status: RunStatus;
  startedAt: string;
  finishedAt?: string;
  durationMs: number;
  error?: string;
  coverStepId?: string;
  /** Full recording; a session-clock offset is omitted unless measured. */
  video?: { path: string; startOffsetMs?: number };
  steps: ScenarioStepResult[];
}

export type LocalJobStatus =
  | 'queued'
  | 'running'
  | 'finalizing'
  | 'passed'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

/** Durable local execution state; callbacks and secrets are never presets. */
export interface LocalJob {
  id: string;
  name?: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  status: LocalJobStatus;
  options: LaunchOptions;
  testId?: string;
  resultsPath?: string;
  error?: string;
  progress?: RunProgress;
  script?: LocalScriptReference;
}

/** A pre-provisioned script reference; never executable source or an arbitrary path. */
export interface LocalScriptReference {
  id: string;
  sha256: string;
}

/** Reusable named configuration, independent from immutable run snapshots. */
export interface LocalDefinition {
  id: string;
  name: string;
  description?: string;
  options: LaunchOptions;
  createdAt: string;
  updatedAt: string;
  script?: LocalScriptReference;
}

/** Capture metadata used to browse the local result library. */
export interface LocalResultSummary {
  testId: string;
  url: string;
  name?: string;
  description?: string;
  browser?: string;
  date: string;
  status: string;
  hasScreenshot: boolean;
  scenario?: unknown;
}

/**
 * Union type for all test results
 */
export type TestResult = SuccessfulTestResult | FailedTestResult;

// ============================================================================
// Metrics Types
// ============================================================================

/**
 * Server timing entry from Performance API
 */
export interface ServerTiming {
  name: string;
  description: string;
  duration: number;
}

/**
 * Navigation timing from Performance API
 */
export interface NavigationTiming {
  name: string;
  entryType: string;
  startTime: number;
  duration: number;
  navigationStart: number;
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
  domLoading: number;
  domInteractive: number;
  domContentLoadedEventStart: number;
  domContentLoadedEventEnd: number;
  domComplete: number;
  loadEventStart: number;
  loadEventEnd: number;
  serverTiming?: ServerTiming[];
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
  nodeName: string;
  boundingRect: BoundingRect;
  outerHTML: string;
  src?: string;
  currentSrc?: string;
  'background-image'?: string;
  content?: string;
}

/**
 * Largest Contentful Paint event
 */
export interface LCPEvent {
  name: string;
  entryType: string;
  startTime: number;
  size: number;
  url: string;
  id: string;
  loadTime: number;
  renderTime: number;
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
  name: string;
  entryType: string;
  startTime: number;
  value: number;
  hadRecentInput: boolean;
  lastInputTime: number;
  sources?: LayoutShiftSource[];
}

/**
 * All collected metrics
 */
export interface Metrics {
  navigationTiming: NavigationTiming;
  paintTiming: PaintTiming[];
  userTiming: UserTiming[];
  largestContentfulPaint: LCPEvent[];
  layoutShifts: LayoutShift[];
}

// ============================================================================
// Request Types
// ============================================================================

/**
 * Request timing data from Playwright
 */
export interface RequestTiming {
  startTime: number;
  domainLookupStart: number;
  domainLookupEnd: number;
  connectStart: number;
  secureConnectionStart: number;
  connectEnd: number;
  requestStart: number;
  responseStart: number;
  responseEnd: number;
}

/**
 * Request data collected during test
 */
export interface RequestData {
  timing: RequestTiming;
  resourceType: string;
  telescopeId: string;
}

/**
 * Resource timing entry from Performance API
 */
export interface ResourceTiming {
  name: string;
  entryType: string;
  startTime: number;
  duration: number;
  initiatorType: string;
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
}

/**
 * Request priority information
 */
export type PriorityObject = {
  initialPriority: string;
};
export interface PriorityInfo {
  [key: string]: PriorityObject;
}

// ============================================================================
// Console Message
// ============================================================================

/**
 * Console message location
 */
export interface ConsoleLocation {
  url: string;
  lineNumber: number;
  columnNumber: number;
}

/**
 * Console message collected during test
 */
export interface ConsoleMessage {
  type: string;
  text: string;
  location: ConsoleLocation;
}

// ============================================================================
// Result Assets
// ============================================================================

/**
 * Filmstrip frame data
 */
export interface FilmstripFrame {
  num: number;
  filename: string;
  ms: number;
}

/**
 * Result assets from test
 */
export interface ResultAssets {
  filmstrip?: FilmstripFrame[];
  filmstripFiles?: string[];
  videoFile: string | null;
}

// ============================================================================
// Paths
// ============================================================================

/**
 * Test paths configuration
 */
export interface TestPaths {
  temporaryContext: string;
  results: string;
  filmstrip: string;
}

// ============================================================================
// Config File
// ============================================================================

/**
 * Saved configuration in results directory
 */
export interface SavedConfig {
  schemaVersion?: 1;
  testId?: string;
  url: string;
  date: string;
  options: LaunchOptions;
  browserConfig: BrowserConfigOptions;
}

// ============================================================================
// HAR Types
// ============================================================================

/**
 * HTTP Header entry
 */
export interface HTTPHeader {
  name: string;
  value: string;
}

/**
 * The only content encoding Telescope decodes from a HAR response body.
 */
export const BASE64 = 'base64';

/**
 * Allowed values for a HAR entry's `content.encoding` field. `undefined`
 * indicates the body is already plain text.
 */
export type HARContentEncoding = typeof BASE64 | undefined;

/**
 * HAR entry with extended timing data
 */
export interface HarEntry {
  pageref?: string;
  request: {
    url: string;
    method: string;
    headers: HTTPHeader[];
  };
  response: {
    status: number;
    _transferSize?: number;
    content: {
      size: number;
      mimeType: string;
      text?: string;
      encoding: HARContentEncoding;
    };
  };
  time: number;
  startedDateTime: string;
  timings?: Record<string, number>;
  _dns_start?: number;
  _dns_end?: number;
  _connect_start?: number;
  _connect_end?: number;
  _initialPriority?: string;
  _priority?: string;
  _resourceType?: string;
  _secure_start?: number;
  _secure_end?: number;
  _request_start?: number;
  _request_end?: number;
  _response_start?: number;
  _response_end?: number;
  _is_lcp?: boolean;
}

/**
 * HAR page timings
 */
export interface HarPageTimings {
  _TTFB?: number;
  _LCP?: number;
}

/**
 * HAR page
 */
export interface HarPage {
  id?: string;
  startedDateTime?: string;
  title?: string;
  pageTimings: HarPageTimings;
}

/**
 * HAR log
 */
export interface HarLog {
  pages: HarPage[];
  entries: HarEntry[];
  browser: {
    name: string;
    version: string;
  };
}

/**
 * HAR file data
 */
export interface HarData {
  log: HarLog;
}

// ============================================================================
// Baseline Types
// ============================================================================

/** A CSS syntax occurrence that can be resolved against Baseline data. */
export type CSSFeatureDetection =
  CSSDescriptorDetection | CSSPropertyDetection | CSSPropertyValueDetection;

/** A descriptor mapped through the at-rule that defines its BCD namespace. */
export interface CSSDescriptorDetection {
  type: 'descriptor';
  atRule: string;
  bcdKey: string;
  descriptor: string;
  source: CSSFeatureSource;
}

/** Location where a CSS feature occurs. */
export interface CSSFeatureSource {
  file: string;
  line: number;
}

/** A CSS property mapped to its candidate BCD key. */
export interface CSSPropertyDetection {
  type: 'property';
  bcdKey: string;
  property: string;
  source: CSSFeatureSource;
}

/** A CSS property-value pair mapped to its candidate BCD key. */
export interface CSSPropertyValueDetection {
  type: 'property-value';
  bcdKey: string;
  property: string;
  source: CSSFeatureSource;
  value: string;
}

export type JSONPrimitive = boolean | number | string | null;
export type JSONValue =
  JSONPrimitive | JSONValue[] | { [key: string]: JSONValue };

/**
 * Inputs available to the post-performance Baseline pipeline.
 */
export interface BaselinePipelineOptions {
  resultsPath: string;
  url: string;
}

/**
 * A block of CSS to analyse for Baseline feature detection, with its origin.
 *
 * Sources come from two places: external stylesheets recovered from the HAR
 * (see `extractCSSFromHar`) and inline `<style>` blocks read from the live DOM
 * (see `harvestInlineStyles`).
 */
export interface CSSSource {
  /** The CSS text to analyse. This — not {@link file} — is what gets parsed. */
  css: string;
  /**
   * Human-readable provenance for reporting where a feature was found. For
   * external stylesheets this is the request URL; for inline blocks it is a
   * label derived from the page URL. Treat it as a display string, not a URL to
   * parse.
   */
  file: string;
}

/** How a JavaScript or Web API is exposed from the browser global object. */
export type JSAPIKind =
  'constructor' | 'global_function' | 'method' | 'property' | 'static_method';

/** A browser-global API that can be correlated with Baseline compatibility. */
export interface JSAPIRegistryEntry {
  readonly bcdKey: string;
  readonly kind: JSAPIKind;
  readonly path: string;
}

/** Inputs required to collect live-DOM sources in a throwaway browser. */
export interface BaselineDetectionPassOptions {
  auth?: HTTPCredentials | false;
  browserConfig: BrowserConfigOptions;
  cookies?: Cookie | Cookie[];
  headers?: Record<string, string>;
  preparePage: (page: Page) => Promise<void>;
  timeout: number;
  url: string;
}

/** Sources collected from the live page during the shared detection pass. */
export interface BaselineDetectionPassResult {
  inlineCSSSources: CSSSource[];
}

/**
 * Baseline status of a feature: Widely available (`'high'`), Newly available
 * (`'low'`), or not a Baseline feature (`false`).
 */
export type BaselineStatus = 'high' | 'low' | false;

/** Browsers represented in web-features Baseline support data. */
export type BaselineBrowser =
  | 'chrome'
  | 'chrome_android'
  | 'edge'
  | 'firefox'
  | 'firefox_android'
  | 'safari'
  | 'safari_ios';

/** Browser versions that most-recently introduced a feature (browser -> version). */
export type BaselineSupport = Partial<Record<BaselineBrowser, string>>;

/**
 * Metadata for features formally discouraged by their specification or
 * implementers. Sourced from the web-features package.
 */
export interface Discouraged {
  /** Brief, developer-focused explanation of why the feature is discouraged. */
  reason: string;
  /** Links to formal discouragement notices (spec text, intent-to-unship, etc.). */
  according_to: string[];
  /** web-features feature IDs that substitute some or all of this feature's utility. */
  alternatives?: string[];
  /** Expected or actual removal date, e.g. "2029-12-31". */
  removal_date?: string;
}

/**
 * Baseline status resolved for a single MDN Browser Compatibility Data key,
 * looked up via the web-features package.
 */
export interface BaselineLookupResult {
  /** web-features feature ID that owns the BCD key. */
  featureId: string;
  /** Human-readable feature name. */
  featureName: string;
  /** Baseline classification of the key. */
  baseline: BaselineStatus;
  /**
   * Baseline low date as represented by web-features, possibly prefixed with
   * `≤` when the exact date is uncertain.
   */
  baselineLowDate: string | null;
  /**
   * Baseline high date as represented by web-features, possibly prefixed with
   * `≤` when the exact date is uncertain.
   */
  baselineHighDate: string | null;
  /** Browser versions that most-recently introduced the feature. */
  support: BaselineSupport;
  /** Present only when the feature is formally discouraged. */
  discouraged?: Discouraged;
}

/** A detected HTML BCD key and its number of live-DOM occurrences. */
export interface HTMLFeatureCount {
  bcdKey: string;
  count: number;
}

// ============================================================================
// Window Extensions (for page.evaluate)
// ============================================================================

/**
 * Window extensions for metrics collection
 */
declare global {
  interface Window {
    layoutShifts?: LayoutShift[];
    navTimings?: NavigationTiming[];
    lcpEvents?: LCPEvent[];
  }
}

// ============================================================================
// CLI Options (raw from Commander.js)
// ============================================================================

/**
 * CLI options from Commander.js
 * Numeric and JSON fields are parsed at the CLI boundary via argParser.
 *
 * `url` is optional here because it may be supplied as a positional argument
 * (`telescope https://example.com`) instead of via the `-u, --url` flag. The
 * CLI entry point resolves the final URL from either source before passing
 * the options on to `normalizeCLIConfig` / `launchTest`.
 */
export interface CLIOptions {
  resultsDir?: string;
  script?: string;
  scriptTimeout?: number;
  url?: string;
  baseline?: boolean;
  /** Separate desktop Lighthouse audit of the starting URL. */
  lighthouse?: boolean;
  browser?: string;
  headers?: Record<string, string>;
  cookies?: Cookie | Cookie[];
  flags?: string[];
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
  auth?: HTTPCredentials | false;
  timeout?: number;
  html?: boolean;
  openHtml?: boolean;
  list?: boolean;
  overrideHost?: Record<string, string>;
  zip?: boolean;
  uploadUrl?: string;
  dry?: boolean;
  delay?: Record<string, number>;
  delayUsing?: DelayMethod;
  userAgent?: string;
  agentExtra?: string;
  device?: string;
}

// ============================================================================
// Device Emulation Types
// ============================================================================

/**
 * Custom device descriptor type for configuring browser emulation settings.
 * Based on Playwright's internal DeviceDescriptor type.
 */
export interface CustomDeviceDescriptor {
  /**
   * The viewport dimensions (width and height in pixels) for the emulated device.
   * This controls the visible page area within the browser window.
   */
  viewport: {
    /**
     * Page width in pixels
     */
    width: number;
    /**
     * Page height in pixels
     */
    height: number;
  };
  /**
   * The User-Agent string that will be sent with HTTP requests.
   * This identifies the browser and device to web servers.
   * Example: "Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X)..."
   */
  userAgent: string;
  /**
   * The device scale factor (DPR - Device Pixel Ratio).
   * Represents the ratio between physical pixels and CSS pixels.
   * Common values: 1 (standard displays), 2 (Retina/high-DPI), 3 (high-end mobile)
   */
  deviceScaleFactor: number;
  /**
   * Indicates whether the device is a mobile device.
   * Affects meta viewport tag handling and touch event emulation.
   * Set to true for mobile devices, false for desktop.
   */
  isMobile: boolean;
  /**
   * Indicates whether the device supports touch events.
   * When true, enables touch event listeners and touch-specific behavior.
   */
  hasTouch: boolean;
  /**
   * The default browser engine to use for this device profile.
   * Options: 'chromium', 'firefox', or 'webkit'
   */
  defaultBrowserType: 'chromium' | 'firefox' | 'webkit';
}

// ============================================================================
// Testing types
// ============================================================================

export interface testServerConfig {
  fixturesDirPath: string;
  delay?: number;
  compress?: number;
}

export const mimeTypes: Record<string, string> = {
  avif: 'image/avif',
  css: 'text/css',
  gif: 'image/gif',
  html: 'text/html',
  jpg: 'image/jpeg',
  js: 'text/javascript',
  json: 'application/json',
  jxl: 'image/jpeg-xl',
  png: 'image/png',
  svg: 'image/svg_xml',
  webp: 'image/webp',
  woff2: 'font/woff2',
};

// Managed capture and browser-only custom measurement contracts.
export interface TelescopeDeviceProfile {
  name: string;
  browser: 'chrome' | 'firefox' | 'safari';
  width: number;
  height: number;
  isMobile?: boolean;
}
export interface TelescopeParameter {
  type: 'string' | 'number' | 'boolean';
  value: string | number | boolean;
  secret?: boolean;
}
export interface TelescopeCustomMetric {
  id: string;
  name: string;
  revision: number;
  type: 'number' | 'boolean' | 'string' | 'json';
  unit?: string;
  kind: 'javascript' | 'user-timing' | 'page-value';
  source: string;
  scope: 'view' | 'step';
}
export interface TelescopeCaptureOptions {
  device?: string;
  headers?: Record<string, string>;
  cookies?: Record<string, unknown>[];
  flags?: string[];
  blockDomains?: string[];
  block?: string[];
  delay?: Record<string, number>;
  delayUsing?: 'continue' | 'fulfill';
  firefoxPrefs?: Record<string, string | number | boolean>;
  connectionType?:
    'cable' | 'dsl' | '4g' | '3g' | '3gfast' | '3gslow' | '2g' | 'fios';
  frameRate?: number;
  disableJS?: boolean;
  debug?: boolean;
  auth?: { username: string; password: string; origin?: string };
  overrideHost?: Record<string, string>;
  userAgent?: string;
  agentExtra?: string;
  parameters?: Record<string, TelescopeParameter>;
  customMetrics?: TelescopeCustomMetric[];
}

export interface TelescopeVariableContext {
  url: string;
  testId: string;
  run: number;
  cached: boolean;
  version: string;
}
