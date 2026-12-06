import { readWebPageTestMetrics } from './telescope-webpagetest.ts';
import { readTelescopeCustomMetrics } from './telescope-custom-metrics.ts';
import type { ConfigJson, ReportArtifacts, ScenarioManifest } from './telescope-report.ts';
import type { TelescopeLocationSnapshot, TelescopeResult, TelescopeRuntimeSnapshot, TelescopeThrottleSnapshot } from './telescope-result.ts';
import { readTelescopeSummary } from './telescope-summary.ts';

const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim() && value.length <= 4096 && !/[\u0000-\u001f\u007f]/.test(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const strings = (source: unknown, keys: string[]): Record<string, string> => Object.fromEntries(record(source) ? keys.flatMap(key => text(source[key]) ? [[key, source[key]]] : []) : []);

/** Authorization comes from the server's authenticated session, never a route or query parameter. */
export function canAccessTelescopeConfiguration(session: unknown): boolean {
  return record(session) && session.demo !== true && session.demo_mode !== true && record(session.user) && session.user.is_system_admin === true;
}

function registryText(value: unknown): string | undefined {
  return text(value) && !/\bvmi\d+\b|\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:\[[a-f0-9:.%a-z-]+\]|(?<!\w)(?:[a-f0-9]{0,4}:){2,}[a-f0-9:.]*)|\b[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,63}\b/i.test(value) ? value : undefined;
}

/** Four public registry fields, independent of the private server mapping. */
export function publicTelescopeLocation(result: Pick<TelescopeResult, 'location' | 'locationDetails'>): TelescopeLocationSnapshot {
  const location = result.locationDetails;
  const name = registryText(location?.name) ?? registryText(result.location) ?? 'Unavailable';
  const geo = registryText(location?.geo) ?? [location?.city, location?.region, location?.country].map(registryText).filter(Boolean).join(', ');
  return { name, ...strings({ geo, provider: registryText(location?.provider), slug: registryText(location?.slug) }, ['geo', 'provider', 'slug']) };
}

/** Never advertise configuration, identity, runtime metadata or a complete private ZIP publicly. */
export function isRestrictedTelescopeArtifact(path: unknown): boolean {
  if (typeof path !== 'string') return true;
  let pathname: string;
  try { pathname = decodeURIComponent(path.split(/[?#]/, 1)[0]).replaceAll('\\', '/'); }
  catch { return true; }
  const basename = pathname.split('/').at(-1) ?? '';
  if (pathname.split('/').some(part => part === '..' || part === '.')) return true;
  return !/^(?:metrics|resources|console|scenario|imported-metrics|custom-metrics)\.json$|^pageload\.har$|\.(?:png|jpe?g|webp|svg|webm|mp4)$/i.test(basename);
}

/** Inline references need the same public boundary as manifest entries, including their expected media type. */
function artifactReference(value: string | null | undefined, isSystemAdmin: boolean, kind: 'image' | 'video' | 'har'): string | null | undefined {
  if (isSystemAdmin || value == null) return value;
  if (!text(value) || value.includes('\\')) return null;
  try {
    const url = new URL(value, 'https://telescope-artifacts.invalid/');
    if (url.username || url.password) return null;
    // Browser-created local media is supported without an artifact filename.
    if (url.protocol === 'blob:') return kind === 'har' ? null : value;
    if (!['http:', 'https:'].includes(url.protocol) || isRestrictedTelescopeArtifact(url.pathname)) return null;
    const pathname = decodeURIComponent(url.pathname);
    const extension = kind === 'image' ? /\.(?:png|jpe?g|webp|svg)$/i : kind === 'video' ? /\.(?:webm|mp4)$/i : /\.har$/i;
    return extension.test(pathname) ? value : null;
  } catch { return null; }
}

function resourceLimits(source: unknown): Record<string, number | null> {
  return Object.fromEntries(record(source) ? ['cpuLimit', 'memoryLimitBytes', 'swapLimitBytes', 'sharedMemoryBytes']
    .flatMap(key => source[key] === null || finite(source[key]) ? [[key, source[key]]] : []) : []);
}

function throttle(source: unknown): TelescopeThrottleSnapshot | undefined {
  if (!record(source) || !['real', 'emulated', 'none', 'unavailable'].includes(String(source.mode))) return undefined;
  return { mode: source.mode, ...strings(source, ['profile']), ...Object.fromEntries(['slowdown', 'downloadKbps', 'uploadKbps', 'latencyMs', 'packetLossPercent']
    .flatMap(key => finite(source[key]) ? [[key, source[key]]] : [])) } as TelescopeThrottleSnapshot;
}

/** Explicit administrative fields only: Docker inspect, credentials and environment objects are never copied. */
export function projectTelescopeRuntime(source: TelescopeRuntimeSnapshot | undefined): TelescopeRuntimeSnapshot | undefined {
  if (!source) return undefined;
  const cpuThrottling = throttle(source.cpuThrottling), networkThrottling = throttle(source.networkThrottling);
  return { ...strings(source, ['image', 'imageTag', 'imageDigest', 'os', 'architecture', 'kernel', 'dockerVersion', 'nodeVersion', 'agentVersion', 'cpuAffinity', 'throttling', 'measurementScope']),
    ...resourceLimits(source), ...(source.requested ? { requested: resourceLimits(source.requested) } : {}),
    ...(cpuThrottling ? { cpuThrottling } : {}), ...(networkThrottling ? { networkThrottling } : {}),
    ...Object.fromEntries(['observedCpuPercent', 'peakMemoryBytes', 'durationMs', 'concurrentTests'].flatMap(key => finite(source[key as keyof TelescopeRuntimeSnapshot]) ? [[key, source[key as keyof TelescopeRuntimeSnapshot]]] : [])),
    ...Object.fromEntries(['startedAt', 'completedAt'].flatMap(key => text(source[key as keyof TelescopeRuntimeSnapshot]) && Number.isFinite(Date.parse(String(source[key as keyof TelescopeRuntimeSnapshot]))) ? [[key, source[key as keyof TelescopeRuntimeSnapshot]]] : [])) };
}

const secretFlags = /^(?:auth|headers?|cookies?|uploadurl|args|browserargs|ignoredefaultargs|httpcredentials|env|environment|password|passwd|username|token|apikey|authorization|proxycredentials|agentextra)$/;
/** Only argv arrays are accepted; raw shell commands cannot be safely projected into an API payload. */
function safeCommand(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.every(text)) return undefined;
  if (value.length === 1 && /\s/.test(value[0])) return undefined;
  const output: string[] = [];
  for (let index = 0; index < value.length; index++) {
    const argument = value[index], equals = argument.indexOf('='), flag = equals < 0 ? argument : argument.slice(0, equals);
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(argument)) output.push(`${argument.slice(0, equals)}=[redacted]`);
    else if (/^-/.test(flag) && (secretFlags.test(flag.replace(/^-+/, '').replace(/[-_]/g, '').toLowerCase()) || flag === '-h' || flag === '-c' || /^-[hc].+/.test(argument))) {
      const short = /^-[hc](.+)/.exec(argument);
      if (short) output.push(`${argument.slice(0, 2)}[redacted]`);
      else output.push(equals >= 0 ? `${flag}=[redacted]` : flag, ...(equals < 0 ? ['[redacted]'] : []));
      let hidden = equals >= 0 ? argument.slice(equals + 1) : short ? short[1] : index + 1 < value.length ? value[++index] : '';
      if (/^\s*[\[{]/.test(hidden)) {
        // Some importers split unquoted JSON into several argv values. Consume the entire secret.
        const balance = (input: string) => {
          let depth = 0, quote = false, escaped = false;
          for (const character of input) {
            if (escaped) escaped = false;
            else if (quote && character === '\\') escaped = true;
            else if (character === '"') quote = !quote;
            else if (!quote && /[\[{]/.test(character)) depth++;
            else if (!quote && /[\]}]/.test(character)) depth--;
          }
          return depth;
        };
        while (balance(hidden) > 0 && index + 1 < value.length) hidden += ` ${value[++index]}`;
      }
    } else if (/^https?:\/\//i.test(argument)) output.push(safeTarget(argument));
    else output.push(argument);
  }
  return output;
}

function safeTarget(value: unknown): string {
  if (typeof value !== 'string') return 'Unavailable';
  try { const url = new URL(value); if (!['http:', 'https:'].includes(url.protocol)) return 'Unavailable'; url.username = ''; url.password = ''; return url.href; }
  catch { return 'Unavailable'; }
}

/** Administrator config allowlist; secrets, request headers/cookies and environment variables are always omitted. */
export function projectTelescopeConfiguration(config: ConfigJson): ConfigJson {
  const input = config.options ?? {}, browser = config.browserConfig ?? {};
  const options: Record<string, unknown> = { url: safeTarget(input.url), ...strings(input, ['browser', 'connectionType', 'delayUsing', 'userAgent']) };
  for (const key of ['cpuThrottle', 'width', 'height', 'frameRate', 'timeout'] as const) if (finite(input[key])) options[key] = input[key];
  for (const key of ['disableJS', 'debug', 'html', 'openHtml', 'list', 'dry', 'zip'] as const) if (typeof input[key] === 'boolean') options[key] = input[key];
  if (input.connectionType === false) options.connectionType = false;
  for (const key of ['block', 'blockDomains'] as const) if (Array.isArray(input[key])) options[key] = input[key].filter(text);
  if (record(input.delay)) options.delay = Object.fromEntries(Object.entries(input.delay).filter(([key, value]) => text(key) && finite(value)));
  const command = safeCommand(input.command); if (command) options.command = command;
  const dimensions = (value: unknown) => Object.fromEntries(record(value) ? ['width', 'height'].flatMap(key => finite(value[key]) ? [[key, value[key]]] : []) : []);
  const browserConfig: Record<string, unknown> = { ...strings(browser, ['engine', 'channel', 'userAgent']), viewport: dimensions(browser.viewport) };
  for (const key of ['headless', 'javaScriptEnabled'] as const) if (typeof browser[key] === 'boolean') browserConfig[key] = browser[key];
  if (browser.recordHar) browserConfig.recordHar = { ...strings(browser.recordHar, ['path']) };
  if (browser.recordVideo) browserConfig.recordVideo = { ...strings(browser.recordVideo, ['dir']), size: dimensions(browser.recordVideo.size) };
  return { url: safeTarget(config.url), date: text(config.date) && Number.isFinite(Date.parse(config.date)) ? config.date : 'Unavailable', options, browserConfig } as ConfigJson;
}

function projectScenario(scenario: ScenarioManifest | null | undefined, isSystemAdmin: boolean): ScenarioManifest | null | undefined {
  if (!scenario) return scenario;
  return { schemaVersion: 1, ...strings(scenario, ['name', 'status', 'startedAt', 'finishedAt', 'error', 'coverStepId']), durationMs: scenario.durationMs,
    ...(scenario.video && artifactReference(scenario.video.path, isSystemAdmin, 'video') ? { video: { path: scenario.video.path, ...(finite(scenario.video.startOffsetMs) ? { startOffsetMs: scenario.video.startOffsetMs } : {}) } } : {}),
    steps: scenario.steps.map(step => ({ id: step.id, order: step.order, name: step.name, kind: step.kind, status: step.status, artifactBase: step.artifactBase, metricScope: step.metricScope,
      ...strings(step, ['startingUrl', 'endingUrl', 'error']), ...Object.fromEntries(['startOffsetMs', 'durationMs', 'documentTimeOrigin'].flatMap(key => finite(step[key as keyof typeof step]) ? [[key, step[key as keyof typeof step]]] : [])),
      ...(step.artifacts ? { artifacts: Object.fromEntries(Object.entries(step.artifacts).filter(([name, artifact]) => isSystemAdmin || !isRestrictedTelescopeArtifact(artifact.path) && (/^(?:metrics|resources|console|har|screenshot|frames|video)$/i.test(name) || !isRestrictedTelescopeArtifact(name)))
        .map(([name, artifact]) => [name, { path: artifact.path, ...(finite(artifact.size) ? { size: artifact.size } : {}), ...strings(artifact, ['sha256']) }])) } : {}),
      ...(step.media ? { media: { status: step.media.status, ...strings(step.media, ['reason']),
        ...(artifactReference(step.media.videoPath, isSystemAdmin, 'video') ? { videoPath: step.media.videoPath } : {}),
        ...(finite(step.media.frameRate) && step.media.frameRate > 0 ? { frameRate: step.media.frameRate } : {}),
        ...(step.media.frames ? { frames: step.media.frames.filter(frame => artifactReference(frame.path, isSystemAdmin, 'image')).map(frame => ({ path: frame.path, ms: frame.ms })) } : {}),
        ...(step.media.alignment ? { alignment: { method: step.media.alignment.method, uncertaintyMs: step.media.alignment.uncertaintyMs, videoStartMs: step.media.alignment.videoStartMs } } : {}) } } : {}) })) } as ScenarioManifest;
}

/** Apply before serializing inline artifacts; public loaders must also skip restricted network fetches. */
export function projectTelescopeArtifacts(artifacts: ReportArtifacts, isSystemAdmin = false): ReportArtifacts {
  const admin = isSystemAdmin === true;
  return { importedMetrics: readWebPageTestMetrics(artifacts.importedMetrics), customMetrics: readTelescopeCustomMetrics({ version: 1, source: artifacts.customMetrics?.[0]?.source ?? 'cbt', results: artifacts.customMetrics ?? [] }), metrics: artifacts.metrics, har: artifacts.har, resources: artifacts.resources, console: artifacts.console,
    screenshot: artifactReference(artifacts.screenshot, admin, 'image'),
    frames: artifacts.frames?.filter(frame => artifactReference(frame.filename, admin, 'image') && (frame.src == null || artifactReference(frame.src, admin, 'image')))
      .map(frame => ({ filename: frame.filename, ms: frame.ms, num: frame.num, src: frame.src })),
    video: artifactReference(artifacts.video, admin, 'video'), videoMime: artifacts.videoMime, fullSessionVideo: artifactReference(artifacts.fullSessionVideo, admin, 'video'),
    scenario: projectScenario(artifacts.scenario, admin), scenarioError: artifacts.scenarioError,
    ...(admin && artifacts.config ? { config: projectTelescopeConfiguration(artifacts.config) } : {}),
    ...(artifacts.steps ? { steps: Object.fromEntries(Object.entries(artifacts.steps).map(([id, step]) => [id, projectTelescopeArtifacts(step, admin)])) } : {}),
    files: artifacts.files?.filter(file => admin || !isRestrictedTelescopeArtifact(file)),
    downloads: { ...(admin ? { zip: artifacts.downloads?.zip } : {}), har: artifactReference(artifacts.downloads?.har, admin, 'har'), fullHar: artifactReference(artifacts.downloads?.fullHar, admin, 'har') },
    warnings: artifacts.warnings?.filter(text) };
}

/** Shared mock/loader response projection. A client-side hide is not an authorization boundary. */
export function projectTelescopeResult(result: TelescopeResult, isSystemAdmin = false): TelescopeResult {
  const admin = isSystemAdmin === true, locationDetails = publicTelescopeLocation(result);
  const summary = readTelescopeSummary(result.summary);
  const output: TelescopeResult = { id: result.id, name: result.name, description: result.description, url: result.url, capturedAt: result.capturedAt,
    ...(result.isPublic ? { isPublic: true } : {}), ...(result.visibilityRevision !== undefined ? { visibilityRevision: result.visibilityRevision } : {}),
    ...(result.customMetrics ? { customMetrics: result.customMetrics } : {}),
    browser: result.browser, browserVersion: result.browserVersion, agent: summary?.provenance === 'webpagetest' ? 'WebPageTest' : admin ? result.agent : 'Telescope', viewport: result.viewport, network: result.network, timeout: result.timeout,
    advanced: {}, source: result.source, metrics: { lcp: result.metrics.lcp, cls: result.metrics.cls, fcp: result.metrics.fcp, ttfb: result.metrics.ttfb, load: result.metrics.load },
    screenshot: artifactReference(result.screenshot, admin, 'image') ?? null, hasVideo: result.hasVideo, ownerUserId: result.ownerUserId, traceId: result.traceId,
    location: locationDetails.name, locationDetails: admin ? { ...locationDetails, ...strings(result.locationDetails, ['id', 'host']) } : locationDetails,
    sample: result.sample, contentRating: result.contentRating, ratingEnabled: result.ratingEnabled, ...(summary ? { summary } : {}),
    ...(result.artifacts ? { artifacts: projectTelescopeArtifacts(result.artifacts, admin) } : {}),
    ...(result.artifactSource ? { artifactSource: { baseUrl: result.artifactSource.baseUrl, files: result.artifactSource.files.filter(file => admin || !isRestrictedTelescopeArtifact(file)),
      ...(admin && result.artifactSource.zipUrl ? { zipUrl: result.artifactSource.zipUrl } : {}), ...(result.artifactSource.ratingUrl ? { ratingUrl: result.artifactSource.ratingUrl } : {}),
      ...(finite(result.artifactSource.mediaFrameRate) && result.artifactSource.mediaFrameRate > 0 ? { mediaFrameRate: result.artifactSource.mediaFrameRate } : {}) } } : {}) };
  if (admin) {
    output.runtime = projectTelescopeRuntime(result.runtime);
    if (result.storage) output.storage = { provider: result.storage.provider, objectPrefix: result.storage.objectPrefix, uploadState: result.storage.uploadState,
      cleanupState: result.storage.cleanupState, ...strings(result.storage, ['userId', 'verifiedAt', 'receiptId', 'cleanedAt']),
      ...(finite(result.storage.expectedArtifacts) ? { expectedArtifacts: result.storage.expectedArtifacts } : {}), ...(finite(result.storage.verifiedArtifacts) ? { verifiedArtifacts: result.storage.verifiedArtifacts } : {}) };
  }
  return output;
}
