import { readWebPageTestMetrics, type WebPageTestMetrics } from '../../../../src/lib/host/telescope-webpagetest.ts';
import { readTelescopeCustomMetrics } from '../../../../src/lib/host/telescope-custom-metrics.ts';
import type { Har } from '@corridora/waterfall';
import type { TelescopeResult } from '../model.ts';
import type { ConfigJson, ConsoleMessage, FilmstripFrame, MetricsJson, ReportArtifacts, ReportCapture, ResourceTiming, ScenarioManifest, ScenarioStep } from './types.ts';
import { isRestrictedTelescopeArtifact, projectTelescopeArtifacts, projectTelescopeResult } from '../../../../src/lib/host/telescope-result-access.ts';

/** Keeps artifact URLs inert unless they use a supported URL scheme. */
export function safeArtifactUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return value;
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'blob:'].includes(url.protocol) && !url.username && !url.password ? value : null;
  } catch { return null; }
}

export function safePageUrl(value: string): string | null {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; }
  catch { return null; }
}

function safePath(value: string): boolean {
  try {
    const decoded = decodeURIComponent(value);
    return !!decoded && !decoded.startsWith('/') && !decoded.includes('\\') && !decoded.includes('\0')
      && !decoded.includes('?') && !decoded.includes('#') && decoded.split('/').every(part => !!part && part !== '.' && part !== '..');
  } catch { return false; }
}

/** Resolves an allowlisted, result-relative artifact name to its browser URL. */
export function artifactUrl(baseUrl: string, filename: string): string | null {
  if (!safePath(filename)) return null;
  const base = safeArtifactUrl(baseUrl);
  if (!base || base.includes('?') || base.includes('#')) return null;
  return `${base.replace(/\/+$/, '')}/${filename.split('/').map(encodeURIComponent).join('/')}`;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Rejects unsupported journeys before selecting any scoped artifact path. */
export function scenarioFrom(value: unknown): ScenarioManifest | null {
  if (value == null) return null;
  if (!record(value) || value.schemaVersion !== 1 || !Array.isArray(value.steps) || !value.steps.length
    || typeof value.durationMs !== 'number' || !Number.isFinite(value.durationMs)) throw new Error('This journey uses an unsupported or invalid scenario format.');
  const ids = new Set<string>();
  const orders = new Set<number>();
  const bases = new Set<string>();
  for (const step of value.steps) {
    if (!record(step) || typeof step.id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(step.id) || ids.has(step.id)
      || typeof step.order !== 'number' || !Number.isInteger(step.order) || step.order < 0 || orders.has(step.order)
      || typeof step.name !== 'string' || !['navigation', 'interaction'].includes(String(step.kind))
      || !['pending', 'running', 'passed', 'failed', 'skipped', 'cancelled'].includes(String(step.status))
      || typeof step.artifactBase !== 'string' || !safePath(step.artifactBase) || !step.artifactBase.startsWith('steps/') || bases.has(step.artifactBase)
      || step.metricScope !== (step.kind === 'interaction' ? 'interval' : 'navigation')) throw new Error('This journey uses an unsupported or invalid scenario format.');
    if (step.durationMs !== undefined && (typeof step.durationMs !== 'number' || !Number.isFinite(step.durationMs) || step.durationMs < 0)) throw new Error('This journey contains invalid step timing.');
    if (step.media !== undefined) {
      const media = step.media;
      if (!record(media) || !['available', 'unavailable'].includes(String(media.status))) throw new Error('This journey contains invalid step media.');
      if (media.frames !== undefined && (!Array.isArray(media.frames) || !media.frames.every(frame => record(frame)
        && typeof frame.path === 'string' && safePath(frame.path) && frame.path.startsWith(`${step.artifactBase}/filmstrip/`)
        && typeof frame.ms === 'number' && Number.isFinite(frame.ms) && frame.ms >= 0))) throw new Error('This journey contains invalid filmstrip metadata.');
      if (media.videoPath !== undefined && (typeof media.videoPath !== 'string' || !safePath(media.videoPath) || !media.videoPath.startsWith(`${step.artifactBase}/`))) throw new Error('This journey contains invalid video metadata.');
      if (media.alignment !== undefined && (!record(media.alignment) || media.alignment.method !== 'color-calibration'
        || typeof media.alignment.uncertaintyMs !== 'number' || !Number.isFinite(media.alignment.uncertaintyMs) || media.alignment.uncertaintyMs < 0
        || typeof media.alignment.videoStartMs !== 'number' || !Number.isFinite(media.alignment.videoStartMs) || media.alignment.videoStartMs < 0)) throw new Error('This journey contains invalid media alignment.');
    }
    ids.add(step.id); orders.add(step.order); bases.add(step.artifactBase);
  }
  return value as unknown as ScenarioManifest;
}

export function selectedScenarioStep(scenario: ScenarioManifest | null, requested: string | null): ScenarioStep | null {
  return scenario?.steps.find(step => step.id === requested)
    ?? scenario?.steps.find(step => step.status === 'failed') ?? scenario?.steps[0] ?? null;
}

/** Selects one navigation or action without substituting fabricated measurements. */
export function captureFor(result: TelescopeResult, artifacts: ReportArtifacts, requestedStep: string | null, isSystemAdmin = false): ReportCapture {
  artifacts = projectTelescopeArtifacts(artifacts, isSystemAdmin);
  let scenario: ScenarioManifest | null = null;
  let scenarioError = artifacts.scenarioError ?? '';
  try { scenario = scenarioFrom(artifacts.scenario); } catch (error) { scenarioError = (error as Error).message; }
  const step = selectedScenarioStep(scenario, requestedStep);
  const capture = step ? artifacts.steps?.[step.id] ?? {} : artifacts;
  const blocked = !!scenarioError;
  const mediaAvailable = !step || step.media?.status === 'available';
  const screenshot = safeArtifactUrl(capture.screenshot);
  return {
    customMetrics: blocked ? null : capture.customMetrics ?? null,
    importedMetrics: blocked ? null : capture.importedMetrics ?? null,
    metrics: blocked ? null : capture.metrics ?? null,
    har: blocked ? null : capture.har ?? null,
    rootHar: blocked ? null : artifacts.har ?? null,
    resources: blocked ? [] : capture.resources ?? [],
    console: blocked ? [] : capture.console ?? [],
    config: isSystemAdmin ? artifacts.config ?? null : null,
    screenshot: blocked ? null : screenshot,
    frames: blocked || !mediaAvailable ? [] : (capture.frames ?? []).flatMap(frame => {
      const src = safeArtifactUrl(frame.src ?? frame.filename);
      return src && Number.isFinite(frame.ms) && frame.ms >= 0 ? [{ ...frame, src }] : [];
    }).sort((a, b) => a.ms - b.ms),
    video: blocked || !mediaAvailable ? null : safeArtifactUrl(capture.video),
    videoMime: capture.videoMime ?? 'video/webm',
    fullSessionVideo: blocked ? null : safeArtifactUrl(artifacts.fullSessionVideo),
    scenario, step, artifactBase: step ? `${step.artifactBase.replace(/\/+$/, '')}/` : '',
    url: safePageUrl(step?.endingUrl ?? step?.startingUrl ?? result.url) ?? result.url,
    sample: result.sample === true,
    scenarioError,
    warnings: [...(artifacts.warnings ?? []), ...(step ? capture.warnings ?? [] : [])],
    downloads: {
      zip: isSystemAdmin ? safeArtifactUrl(artifacts.downloads?.zip) : null,
      har: safeArtifactUrl(capture.downloads?.har),
      fullHar: step ? safeArtifactUrl(artifacts.downloads?.fullHar ?? artifacts.downloads?.har) : null,
    },
  };
}

/** Loads allowlisted diagnostics; configuration transport is explicitly administrative. */
export async function loadReportArtifacts(result: TelescopeResult, requestedStep: string | null, signal: AbortSignal, isSystemAdmin = false): Promise<ReportArtifacts> {
  result = projectTelescopeResult(result, isSystemAdmin);
  const source = result.artifactSource;
  if (!source) return projectTelescopeArtifacts(result.artifacts ?? {}, isSystemAdmin);
  const files = new Set(source.files.filter(filename => safePath(filename) && (isSystemAdmin || !isRestrictedTelescopeArtifact(filename))));
  const warnings: string[] = [];
  async function read<T>(filename: string, accepts: (value: unknown) => boolean): Promise<T | null> {
    const url = artifactUrl(source!.baseUrl, filename);
    if (!files.has(filename) || !url) return null;
    try {
      const response = await fetch(url, { signal, credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const value: unknown = await response.json();
      if (!accepts(value)) throw new Error('Unsupported artifact format');
      return value as T;
    } catch (error) {
      if (signal.aborted) throw error;
      warnings.push(`${filename} could not be loaded: ${(error as Error).message}`);
      return null;
    }
  }
  const [config, scenarioValue] = await Promise.all([
    isSystemAdmin ? read<ConfigJson>('config.json', value => record(value) && record(value.options) && record(value.browserConfig)) : Promise.resolve(null),
    read<unknown>('scenario.json', record),
  ]);
  let scenario: ScenarioManifest | null = null;
  let scenarioError = '';
  try { scenario = scenarioFrom(scenarioValue); } catch (error) { scenarioError = (error as Error).message; }
  // A listed but unreadable scenario must never turn into an unscoped report.
  if (files.has('scenario.json') && !scenario) scenarioError ||= 'The saved journey could not be loaded.';
  if (scenarioError) return projectTelescopeArtifacts({ config, scenarioError, warnings }, isSystemAdmin);
  const step = selectedScenarioStep(scenario, requestedStep);
  const prefix = step ? `${step.artifactBase}/` : '';
  const isHar = (value: unknown) => record(value) && record(value.log) && Array.isArray(value.log.entries);
  const [metrics, har, resources, consoleMessages, rootHar, importedMetrics, custom] = await Promise.all([
    read<MetricsJson>(`${prefix}metrics.json`, record),
    read<Har>(`${prefix}pageload.har`, isHar),
    read<ResourceTiming[]>(`${prefix}resources.json`, value => Array.isArray(value) && value.every(item => record(item) && typeof item.name === 'string' && typeof item.startTime === 'number' && typeof item.duration === 'number')),
    read<ConsoleMessage[]>(`${prefix}console.json`, value => Array.isArray(value) && value.every(item => record(item) && typeof item.type === 'string' && typeof item.text === 'string')),
    step ? read<Har>('pageload.har', isHar) : Promise.resolve(null),
    read<WebPageTestMetrics>('imported-metrics.json', value => !!readWebPageTestMetrics(value)),
    read<unknown>(`${prefix}custom-metrics.json`, value => readTelescopeCustomMetrics(value) !== null),
  ]);
  const urlFor = (filename: string) => files.has(filename) ? artifactUrl(source.baseUrl, filename) : null;
  const validFrameRate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const frameRate = validFrameRate(source.mediaFrameRate) ? source.mediaFrameRate
    : isSystemAdmin && validFrameRate(config?.options.frameRate) ? config.options.frameRate : null;
  const rootFrames = [...files].filter(name => /^filmstrip\/[^/]+\.(?:jpg|png)$/i.test(name));
  if (!step && rootFrames.length && frameRate === null) warnings.push('Filmstrip timing is unavailable: the capture does not provide an explicit media frame rate. Untimed frames are not placed on a fabricated timeline.');
  const frames: FilmstripFrame[] = step
    ? (step.media?.status === 'available' ? step.media.frames ?? [] : []).flatMap((frame, index) => {
      const src = frame.path.startsWith(`${prefix}filmstrip/`) ? urlFor(frame.path) : null;
      return src ? [{ filename: frame.path, src, ms: frame.ms, num: index + 1 }] : [];
    })
    : frameRate === null ? [] : rootFrames.flatMap(filename => {
      const num = Number(filename.match(/(\d+)\.(?:jpg|png)$/i)?.[1]);
      const src = urlFor(filename);
      const ms = Math.floor((num - 1) * 1000 / frameRate);
      return Number.isFinite(num) && num >= 1 && Number.isFinite(ms) && ms >= 0 && src ? [{ filename, src, num, ms }] : [];
    });
  if (!step && frameRate !== null && frames.length < rootFrames.length) warnings.push('Some filmstrip frames have no usable captured frame index and could not be placed on the timeline.');
  const videoPath = step ? step.media?.status === 'available' && step.media.videoPath?.startsWith(prefix) ? step.media.videoPath : null
    : [...files].find(name => !name.includes('/') && name.endsWith('.webm')) ?? null;
  const selected: ReportArtifacts = {
    importedMetrics, customMetrics: readTelescopeCustomMetrics(custom), metrics, har, resources, console: consoleMessages,
    screenshot: urlFor(`${prefix}screenshot.png`) ?? urlFor(`${prefix}screenshot.jpg`) ?? urlFor(`${prefix}screenshot.jpeg`), frames,
    video: videoPath ? urlFor(videoPath) : null,
    downloads: { har: urlFor(`${prefix}pageload.har`) },
  };
  const root: ReportArtifacts = {
    ...(step ? {} : selected), config, scenario, warnings, files: [...files],
    har: step ? rootHar : har,
    fullSessionVideo: step && scenario?.video?.path ? urlFor(scenario.video.path) : null,
    downloads: { zip: isSystemAdmin ? safeArtifactUrl(source.zipUrl) : null, har: urlFor('pageload.har'), fullHar: step ? urlFor('pageload.har') : null },
  };
  if (step) root.steps = { [step.id]: selected };
  return projectTelescopeArtifacts(root, isSystemAdmin);
}
