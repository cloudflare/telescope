import type { TelescopeResult, TelescopeRuntimeSnapshot, TelescopeThrottleSnapshot } from '../../../../src/lib/host/telescope-result.ts';
import { publicTelescopeLocation } from '../../../../src/lib/host/telescope-result-access.ts';

export interface RuntimeRow { label: string; value: string }
/** Public descriptions must not revive legacy provider/host labels embedded in text. */
export function publicRuntimeText(value: unknown): string {
  return typeof value === 'string' && value.trim() && !/[\u0000-\u001f\u007f]/.test(value)
    && !/\bvmi\d+\b|\b(?:\d{1,3}\.){3}\d{1,3}\b/i.test(value)
    && !/\b[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.[A-Za-z]{2,63}\b/.test(value)
    && !/(?:\[[a-f0-9:.%a-z-]+\]|(?<!\w)(?:[a-f0-9]{0,4}:){2,}[a-f0-9:.]*(?:%[a-z0-9_.-]+)?)/i.test(value) ? value : 'Unavailable';
}
const available = publicRuntimeText;
/** Administrative snapshots still exclude controls and are rendered as text, never HTML. */
export const administrativeRuntimeText = (value: unknown): string => typeof value === 'string' && !!value.trim() && value.length <= 4096 && !/[\u0000-\u001f\u007f]/.test(value) ? value : 'Unavailable';
/** Dotted software versions are not network addresses when read from a version field. */
export function publicRuntimeVersion(value: unknown): string {
  return typeof value === 'string' && /^v?\d+(?:\.\d+){1,5}$/.test(value)
    ? value : available(value);
}
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const natural = (value: unknown): value is number => number(value) && Number.isSafeInteger(value);
const instant = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

export function runtimeLimit(value: number | null | undefined, unit: 'cpu' | 'bytes'): string {
  if (value === null) return 'Unlimited';
  if (!number(value)) return 'Unavailable';
  if (unit === 'cpu') return `${value.toLocaleString('en-GB')} CPU${value === 1 ? '' : 's'}`;
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toLocaleString('en-GB', { maximumFractionDigits: 2 })} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toLocaleString('en-GB', { maximumFractionDigits: 2 })} MiB`;
  if (value >= 1024) return `${(value / 1024).toLocaleString('en-GB', { maximumFractionDigits: 2 })} KiB`;
  return `${value.toLocaleString('en-GB')} bytes`;
}

export function runtimeTime(value: string | undefined): string {
  return instant(value) ? new Date(value).toISOString() : 'Unavailable';
}

export function capturedLocation(result: TelescopeResult): string {
  // These are the captured Postgres location display names, never an agent/host fallback.
  return publicTelescopeLocation(result).name;
}

/** A captured trace association is required, even when a host supplies a destination. */
export function capturedTraceHref(result: TelescopeResult, supplied?: string | null): string | null {
  const id = result.traceId;
  if (typeof id !== 'string' || !/^(?:[a-f0-9]{16}|[a-f0-9]{32})$/i.test(id) || /^0+$/.test(id)) return null;
  const destination = `/observe/traces/${id.toLowerCase()}`;
  return supplied === undefined || supplied === null || supplied === destination ? destination : null;
}

function throttle(snapshot: TelescopeThrottleSnapshot | undefined, legacy?: string): string {
  if (!snapshot) return administrativeRuntimeText(legacy);
  const mode = { real: 'Real resource limit', emulated: 'Browser emulation', none: 'Unthrottled', unavailable: 'Unavailable' }[snapshot.mode];
  if (!mode) return 'Unavailable';
  const profile = administrativeRuntimeText(snapshot.profile);
  const details = [mode, profile === 'Unavailable' ? undefined : profile];
  if (number(snapshot.slowdown)) details.push(`${snapshot.slowdown}× slowdown`);
  if (number(snapshot.downloadKbps)) details.push(`${snapshot.downloadKbps} Kbps down`);
  if (number(snapshot.uploadKbps)) details.push(`${snapshot.uploadKbps} Kbps up`);
  if (number(snapshot.latencyMs)) details.push(`${snapshot.latencyMs} ms latency`);
  if (number(snapshot.packetLossPercent)) details.push(`${snapshot.packetLossPercent}% packet loss`);
  return details.filter(Boolean).join(' · ');
}

export function locationRuntimeRows(result: TelescopeResult, isSystemAdmin = false): { location: RuntimeRow[]; software: RuntimeRow[]; execution: RuntimeRow[]; resources: Array<{ label: string; requested: string; applied: string }> } {
  const location = publicTelescopeLocation(result);
  const locationRows = [{ label: 'Location name', value: location.name }, { label: 'Geo info', value: location.geo || 'Unavailable' },
    { label: 'Provider', value: location.provider || 'Unavailable' }, { label: 'Location slug', value: location.slug || 'Unavailable' }];
  if (isSystemAdmin !== true) return { location: locationRows, software: [], resources: [], execution: [] };
  const runtime = result.runtime;
  const available = administrativeRuntimeText;
  return {
    location: [...locationRows, { label: 'Location registry ID', value: available(result.locationDetails?.id) }, { label: 'Execution host', value: available(result.locationDetails?.host) }],
    software: [{ label: 'Docker image', value: available(runtime?.image) }, { label: 'Image tag', value: available(runtime?.imageTag) },
      { label: 'Immutable image digest', value: available(runtime?.imageDigest) }, { label: 'Container OS / architecture', value: available([runtime?.os, runtime?.architecture].filter(Boolean).join(' · ')) },
      { label: 'Host kernel', value: available(runtime?.kernel) }, { label: 'Docker Engine', value: available(runtime?.dockerVersion) },
      { label: 'Telescope agent', value: available(runtime?.agentVersion) }, { label: 'Node.js', value: available(runtime?.nodeVersion) },
      { label: 'Browser used', value: [available(result.browser), publicRuntimeVersion(result.browserVersion)].filter(value => value !== 'Unavailable').join(' ') || 'Unavailable' }],
    resources: [['CPU allocation', 'cpuLimit', 'cpu'], ['Memory', 'memoryLimitBytes', 'bytes'], ['Swap', 'swapLimitBytes', 'bytes'], ['Shared memory', 'sharedMemoryBytes', 'bytes']].map(([label, key, unit]) => ({
      label, requested: runtimeLimit(runtime?.requested?.[key as keyof NonNullable<TelescopeRuntimeSnapshot['requested']>], unit as 'cpu' | 'bytes'),
      applied: runtimeLimit(runtime?.[key as 'cpuLimit' | 'memoryLimitBytes' | 'swapLimitBytes' | 'sharedMemoryBytes'], unit as 'cpu' | 'bytes'),
    })),
    execution: [{ label: 'CPU throttling applied', value: throttle(runtime?.cpuThrottling, runtime?.throttling) },
      { label: 'Network throttling applied', value: throttle(runtime?.networkThrottling) }, { label: 'Started', value: runtimeTime(runtime?.startedAt) },
      { label: 'Completed', value: runtimeTime(runtime?.completedAt) }, { label: 'Execution duration', value: number(runtime?.durationMs) ? `${(runtime.durationMs / 1000).toLocaleString('en-GB', { maximumFractionDigits: 3 })} s` : 'Unavailable' },
      { label: 'CPU affinity', value: available(runtime?.cpuAffinity) }, { label: 'Concurrent tests sharing the runner', value: natural(runtime?.concurrentTests) ? String(runtime.concurrentTests) : 'Unavailable' },
      { label: 'Observed CPU usage', value: number(runtime?.observedCpuPercent) ? `${runtime.observedCpuPercent.toLocaleString('en-GB')}%` : 'Unavailable' },
      { label: 'Observed peak memory', value: runtimeLimit(runtime?.peakMemoryBytes, 'bytes') }, { label: 'Observation scope', value: available(runtime?.measurementScope) }],
  };
}

export function storageReceipt(result: TelescopeResult): { verified: boolean; state: string; cleanup: string; tone: 'good' | 'warning' | 'neutral'; rows: RuntimeRow[] } {
  const storage = result.storage;
  if (!storage) return { verified: false, state: 'Storage receipt unavailable', cleanup: 'Local cleanup status unavailable', tone: 'neutral', rows: [] };
  const prefix = storage.userId && /^[a-zA-Z0-9_-]+$/.test(storage.userId) && /^[a-zA-Z0-9_-]+$/.test(result.id)
    ? `${storage.userId}/${result.id}/` : null;
  const verified = storage.provider === 'Cloudflare R2' && storage.uploadState === 'verified' && instant(storage.verifiedAt)
    && typeof storage.receiptId === 'string' && Boolean(storage.receiptId.trim()) && storage.objectPrefix === prefix
    && result.ownerUserId === storage.userId
    && natural(storage.expectedArtifacts) && storage.expectedArtifacts > 0 && storage.verifiedArtifacts === storage.expectedArtifacts;
  const deleted = verified && storage.cleanupState === 'deleted' && instant(storage.cleanedAt) && Date.parse(storage.cleanedAt) >= Date.parse(storage.verifiedAt!);
  const cleanup = deleted ? 'Local artifacts deleted after verified upload' : verified && storage.cleanupState === 'eligible'
    ? 'Eligible for local cleanup' : verified && storage.cleanupState === 'retained' ? 'Local artifacts retained'
      : verified ? 'Local cleanup not confirmed' : 'Retained until upload verification is confirmed';
  return { verified, state: verified ? 'Uploaded and verified in R2' : storage.uploadState === 'failed' ? 'Upload failed' : storage.uploadState === 'uploading' ? 'Upload in progress' : storage.uploadState === 'pending' ? 'Upload pending' : 'Upload verification not confirmed',
    cleanup, tone: verified ? 'good' : 'warning', rows: [
      { label: 'Storage provider', value: available(storage.provider) }, { label: 'Private object prefix', value: available(storage.objectPrefix) },
      { label: 'Verified artifacts', value: natural(storage.verifiedArtifacts) && natural(storage.expectedArtifacts) ? `${storage.verifiedArtifacts} / ${storage.expectedArtifacts}` : 'Unavailable' },
      { label: 'Verification receipt', value: verified ? available(storage.receiptId) : 'Unavailable' }, { label: 'Verified at', value: verified ? runtimeTime(storage.verifiedAt) : 'Unavailable' },
      { label: 'Local cleanup', value: cleanup }, { label: 'Cleaned at', value: deleted ? runtimeTime(storage.cleanedAt) : 'Unavailable' },
    ] };
}

/** Explicit design fixture only. Real results never inherit these example measurements. */
export function sampleResultEnvironment(result: Pick<TelescopeResult, 'id' | 'capturedAt' | 'sample' | 'artifactSource'>): Pick<TelescopeResult, 'ownerUserId' | 'location' | 'locationDetails' | 'runtime' | 'storage'> {
  if (result.sample !== true || result.artifactSource) return {};
  const start = instant(result.capturedAt) ? Date.parse(result.capturedAt) : Date.parse('2026-11-26T10:00:00Z');
  const userId = 'b1000000-0000-4000-8000-000000000001';
  return { ownerUserId: userId, location: 'Europe', locationDetails: { id: 'contabo-eu', name: 'Europe', geo: 'Europe', provider: 'Contabo', slug: 'europe' },
    runtime: { image: 'corridora/telescope', imageTag: 'design-preview', imageDigest: `sha256:${'a'.repeat(64)}`, os: 'Ubuntu 26.04', architecture: 'amd64', nodeVersion: '24.22.1', agentVersion: 'Design preview',
      cpuLimit: 2, memoryLimitBytes: 2 * 1024 ** 3, swapLimitBytes: 0, sharedMemoryBytes: 1024 ** 3,
      requested: { cpuLimit: 2, memoryLimitBytes: 2 * 1024 ** 3, swapLimitBytes: 0, sharedMemoryBytes: 1024 ** 3 },
      cpuThrottling: { mode: 'real', profile: 'Container CPU quota' }, networkThrottling: { mode: 'none', profile: 'Unthrottled' },
      startedAt: new Date(start).toISOString(), completedAt: new Date(start + 2480).toISOString(), durationMs: 2480, concurrentTests: 1,
      observedCpuPercent: 63.2, peakMemoryBytes: 384 * 1024 ** 2, measurementScope: 'Illustrative container process observation; not a live measurement' },
    storage: { provider: 'Cloudflare R2', userId, objectPrefix: `${userId}/${result.id}/`, uploadState: 'verified',
      verifiedAt: new Date(start + 5000).toISOString(), receiptId: `sample-receipt-${result.id}`, expectedArtifacts: 7, verifiedArtifacts: 7,
      cleanupState: 'deleted', cleanedAt: new Date(start + 8000).toISOString() } };
}
