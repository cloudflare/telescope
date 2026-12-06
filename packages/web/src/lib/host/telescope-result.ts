import type { ReportArtifacts, ReportArtifactSource } from './telescope-report.ts';
import type { TelescopeCustomMetricValue } from './telescope-custom-metrics.ts';
import type { TelescopeCaptureSummary } from './telescope-summary.ts';

export interface CaptureMetrics {
  lcp: number;
  cls: number;
  fcp: number;
  ttfb: number;
  load: number;
}

/** Display name resolved from the PostgreSQL location registry at execution.
 * Later location renames must not rewrite saved results. Public views and
 * public views expose only the location's public registry fields. */
export interface TelescopeLocationSnapshot {
  /** Internal registry identity is returned only to system administrators. */
  id?: string;
  name: string;
  /** Public descriptive registry fields; never inferred from an execution host. */
  provider?: string;
  geo?: string;
  slug?: string;
  region?: string;
  country?: string;
  city?: string;
  /** Execution server mapping is returned only to system administrators. */
  host?: string;
}

export interface TelescopeResourceLimits {
  cpuLimit?: number | null;
  memoryLimitBytes?: number | null;
  swapLimitBytes?: number | null;
  sharedMemoryBytes?: number | null;
}

export interface TelescopeThrottleSnapshot {
  mode: 'real' | 'emulated' | 'none' | 'unavailable';
  profile?: string;
  slowdown?: number;
  downloadKbps?: number;
  uploadKbps?: number;
  latencyMs?: number;
  packetLossPercent?: number;
}

/** Explicit safe fields only; never attach Docker inspect output or environment variables. */
export interface TelescopeRuntimeSnapshot extends TelescopeResourceLimits {
  image?: string;
  imageTag?: string;
  imageDigest?: string;
  os?: string;
  architecture?: string;
  /** Internal compatibility fields, excluded from public views and downloads. */
  kernel?: string;
  dockerVersion?: string;
  nodeVersion?: string;
  agentVersion?: string;
  /** Internal host core identifiers; excluded from public runtime projections. */
  cpuAffinity?: string;
  requested?: TelescopeResourceLimits;
  cpuThrottling?: TelescopeThrottleSnapshot;
  networkThrottling?: TelescopeThrottleSnapshot;
  /** Older publishers can supply a descriptive profile while adopting the structured fields. */
  throttling?: string;
  observedCpuPercent?: number;
  peakMemoryBytes?: number;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  concurrentTests?: number;
  measurementScope?: string;
}

export interface TelescopeResultStorage {
  provider: 'Cloudflare R2';
  objectPrefix: string;
  userId?: string;
  uploadState: 'pending' | 'uploading' | 'verified' | 'failed';
  verifiedAt?: string;
  receiptId?: string;
  expectedArtifacts?: number;
  verifiedArtifacts?: number;
  cleanupState: 'retained' | 'eligible' | 'deleted';
  cleanedAt?: string;
}

export interface TelescopeResult {
  isPublic?: true;
  visibilityRevision?: number;
  customMetrics?: TelescopeCustomMetricValue[];
  id: string;
  name: string;
  description: string;
  url: string;
  capturedAt: string;
  browser: string;
  browserVersion: string;
  agent: string;
  viewport: string;
  network: string;
  timeout: number;
  advanced: Record<string, unknown>;
  source: 'agent' | 'upload';
  metrics: CaptureMetrics;
  summary?: TelescopeCaptureSummary;
  screenshot: string | null;
  hasVideo: boolean;
  ownerUserId?: string;
  traceId?: string | null;
  location?: string;
  locationDetails?: TelescopeLocationSnapshot;
  runtime?: TelescopeRuntimeSnapshot;
  storage?: TelescopeResultStorage;
  sample?: boolean;
  artifacts?: ReportArtifacts;
  artifactSource?: ReportArtifactSource;
  contentRating?: 'safe' | 'unsafe' | 'unknown' | 'in_progress';
  ratingEnabled?: boolean;
  forwarding?: { destinationLabel: string; state: string; error?: string }[];
}
