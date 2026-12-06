import { readTelescopeSummary } from '../../src/lib/host/telescope-summary.ts';
import type { TelescopeJob, TelescopeResult } from './model.ts';

export const ANONYMOUS_HISTORY_KEY = 'corridora.telescope.history.anonymous.v1';
export const SIGNUP_HISTORY_KEY = 'corridora.telescope.history.signup.v1';
export const ACCOUNT_HISTORY_PREFIX = 'corridora.telescope.history.account.v1.';
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const legacyMetricKeys = ['lcp', 'cls', 'fcp', 'ttfb', 'load'] as const;
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value: unknown, max = 10_000): value is string => typeof value === 'string' && value.length <= max && !/[\u0000\u007f]/.test(value);
export const normalizedEmail = (value: string) => value.trim().toLowerCase();
export type HistoryChoice = 'sync' | 'keep';
export interface SignupHistoryConsent { version: 1; email: string; choice: HistoryChoice; ids: string[]; requestedAt: string; completed: boolean }
export interface BrowserHistory { version: 1; results: TelescopeResult[]; jobs: TelescopeJob[] }

/** Media, scenario, configuration and fetch-source fields are never revived from browser storage. */
function inlineHistoryArtifacts(value: unknown): TelescopeResult['artifacts'] | undefined {
  if (!object(value)) return undefined;
  const artifacts: Record<string, unknown> = {};
  if (object(value.metrics)) artifacts.metrics = value.metrics;
  if (Array.isArray(value.resources)) artifacts.resources = value.resources;
  if (Array.isArray(value.console)) artifacts.console = value.console;
  if (object(value.har)) artifacts.har = value.har;
  return Object.keys(artifacts).length ? artifacts as unknown as TelescopeResult['artifacts'] : undefined;
}

function publicLocation(value: unknown): TelescopeResult['locationDetails'] | undefined {
  if (!object(value) || !text(value.name, 256)) return undefined;
  const result: NonNullable<TelescopeResult['locationDetails']> = { name: value.name };
  for (const key of ['geo', 'provider', 'slug'] as const) if (text(value[key], 256)) result[key] = value[key];
  return result;
}

/** Preserve runs created after the consent snapshot, including writes from another tab. */
export function retainedBrowserHistory(saved: BrowserHistory, memory: TelescopeResult[], completed: Set<string>): BrowserHistory {
  const results = new Map(saved.results.filter(result => !completed.has(result.id)).map(result => [result.id, result]));
  for (const result of memory) if (!completed.has(result.id) && !results.has(result.id)) results.set(result.id, result);
  return { version: 1, results: [...results.values()], jobs: saved.jobs.filter(job => !job.resultId || !completed.has(job.resultId)) };
}

/** A failed update must invalidate an older opt-in rather than leave stale consent eligible. */
export function persistSignupConsent(storage: Pick<Storage, 'setItem' | 'removeItem'>, consent: SignupHistoryConsent | null): boolean {
  try {
    if (consent) storage.setItem(SIGNUP_HISTORY_KEY, JSON.stringify(consent));
    else storage.removeItem(SIGNUP_HISTORY_KEY);
    return true;
  } catch {
    try { storage.removeItem(SIGNUP_HISTORY_KEY); } catch { /* Storage itself is unavailable; no in-memory opt-in is retained. */ }
    return false;
  }
}

/** Treat browser storage as input, and never restore remote artifact URLs or account assertions. */
export function restoreBrowserHistory(raw: string | null): BrowserHistory {
  if (!raw) return { version: 1, results: [], jobs: [] };
  const saved: unknown = JSON.parse(raw);
  if (!object(saved) || saved.version !== 1 || !Array.isArray(saved.results) || !Array.isArray(saved.jobs)
    || saved.results.length > 5000 || saved.jobs.length > 5000) throw new Error('Invalid browser history');
  const results: TelescopeResult[] = [];
  const seen = new Set<string>();
  for (const value of saved.results) {
    if (!object(value) || !text(value.id, 160) || !UUID.test(value.id) || seen.has(value.id)
      || !text(value.url, 4096) || !text(value.name, 256) || !text(value.description) || !text(value.capturedAt, 64)
      || !Number.isFinite(Date.parse(value.capturedAt)) || !text(value.browser, 128) || !object(value.metrics)) throw new Error('Invalid browser result');
    const url = new URL(value.url);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid browser result URL');
    const capturedMetrics = value.metrics;
    const metrics = Object.fromEntries(legacyMetricKeys.map(key => {
      const metric = capturedMetrics[key];
      if (metric !== null && (typeof metric !== 'number' || !Number.isFinite(metric) || metric < 0)) throw new Error('Invalid browser metric');
      return [key, metric === null ? NaN : metric];
    })) as unknown as TelescopeResult['metrics'];
    seen.add(value.id);
    results.push({ id: value.id, name: value.name, description: value.description, url: url.href,
      capturedAt: value.capturedAt, browser: value.browser, browserVersion: text(value.browserVersion, 256) ? value.browserVersion : '',
      agent: 'This browser', viewport: text(value.viewport, 256) ? value.viewport : 'Unavailable',
      network: text(value.network, 256) ? value.network : 'Unavailable',
      timeout: typeof value.timeout === 'number' && Number.isFinite(value.timeout) && value.timeout > 0 ? value.timeout : 30,
      advanced: {}, source: value.source === 'upload' ? 'upload' : 'agent', metrics,
      screenshot: value.screenshot === '/cbt/sample-page.svg' ? value.screenshot
        : typeof value.screenshot === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value.screenshot) ? value.screenshot : null,
      hasVideo: false, sample: value.sample === true, artifacts: inlineHistoryArtifacts(value.artifacts),
      locationDetails: publicLocation(value.locationDetails),
      ...(text(value.location, 256) ? { location: value.location } : {}) });
  }
  const jobs = saved.jobs.filter((value): value is TelescopeJob => object(value) && typeof value.id === 'string' && UUID.test(value.id)
    && typeof value.url === 'string' && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))
    && typeof value.name === 'string' && typeof value.browser === 'string' && typeof value.agentId === 'string'
    && ['queued', 'running', 'completed', 'failed', 'cancelled'].includes(String(value.state)));
  return { version: 1, results, jobs };
}

export function restoreSignupConsent(raw: string | null): SignupHistoryConsent | null {
  if (!raw) return null;
  const value: unknown = JSON.parse(raw);
  if (!object(value) || value.version !== 1 || !text(value.email, 320) || !['sync', 'keep'].includes(String(value.choice))
    || !Array.isArray(value.ids) || !value.ids.every(id => typeof id === 'string' && UUID.test(id))
    || !text(value.requestedAt, 64) || !Number.isFinite(Date.parse(value.requestedAt)) || typeof value.completed !== 'boolean') return null;
  return { version: 1, email: normalizedEmail(value.email), choice: value.choice as HistoryChoice,
    ids: [...new Set(value.ids)], requestedAt: value.requestedAt, completed: value.completed };
}

/** Only a completed signup for the selected email may consume the explicit sync choice. */
export function signupHistoryCanSync(consent: SignupHistoryConsent | null, email: string | null | undefined): boolean {
  return Boolean(consent?.choice === 'sync' && consent.completed && email && consent.email === normalizedEmail(email));
}

/** Inline diagnostics only: supplied URLs are never fetched or forwarded by an import. */
export function browserHistoryImport(result: TelescopeResult): Record<string, unknown> {
  const artifacts: Record<string, unknown> = {};
  for (const field of ['metrics', 'resources', 'console', 'har'] as const) {
    const value = result.artifacts?.[field];
    if (value !== null && value !== undefined) artifacts[field] = value;
  }
  if (result.screenshot?.startsWith('data:image/png;base64,')) artifacts.screenshot = result.screenshot;
  return { id: result.id, name: result.name, url: result.url, capturedAt: result.capturedAt, browser: result.browser,
    browserVersion: result.browserVersion, description: result.description, viewport: result.viewport, network: result.network,
    timeout: result.timeout, sample: result.sample === true,
    metrics: Object.fromEntries(legacyMetricKeys.map(key => {
      const number = result.metrics[key];
      return [key, Number.isFinite(number) ? number : null];
    })), ...(Object.keys(artifacts).length ? { artifacts } : {}),
    ...(publicLocation(result.locationDetails) ? { locationDetails: publicLocation(result.locationDetails) }
      : result.location ? { locationDetails: { name: result.location } } : {}) };
}

/** An API result has only fixed, owner-authorized artifact paths on this origin. */
export function libraryResult(value: unknown): TelescopeResult {
  if (!object(value) || !text(value.id, 160) || !/^[A-Za-z0-9_-]+$/.test(value.id)
    || !text(value.name, 256) || !text(value.url, 4096) || !text(value.description) || !text(value.capturedAt, 64)
    || !Number.isFinite(Date.parse(value.capturedAt)) || !text(value.browser, 128) || !object(value.metrics) || !object(value.artifactSource))
    throw new Error('The account library returned invalid result data.');
  const api = `/web/api/v1/cbt/tests/${encodeURIComponent(value.id)}/`;
  const local = `/cbt/library-api/tests/${encodeURIComponent(value.id)}/`;
  const files = value.artifactSource.files;
  if (value.artifactSource.baseUrl !== api + 'artifacts/' || !Array.isArray(files) || files.length > 10_000
    || !files.every(file => typeof file === 'string' && file.split('/').every(part => /^[A-Za-z0-9_@.-]+$/.test(part) && !part.startsWith('.'))))
    throw new Error('The account library returned invalid artifact data.');
  const summary = readTelescopeSummary(value.summary);
  const capturedMetrics = summary?.metrics ?? value.metrics;
  const metrics = Object.fromEntries(legacyMetricKeys.map(key => {
    const metric = capturedMetrics[key];
    return [key, typeof metric === 'number' && Number.isFinite(metric) && metric >= 0 ? metric : NaN];
  })) as unknown as TelescopeResult['metrics'];
  const screenshot = value.screenshot === api + 'artifacts/screenshot.png' && files.includes('screenshot.png') ? local + 'artifacts/screenshot.png' : null;
  return { ...value, id: value.id, name: value.name, url: value.url, description: value.description,
    capturedAt: value.capturedAt, browser: value.browser, browserVersion: text(value.browserVersion, 256) ? value.browserVersion : '',
    agent: text(value.agent, 256) ? value.agent : 'Telescope', viewport: text(value.viewport, 256) ? value.viewport : 'Unavailable',
    network: text(value.network, 256) ? value.network : 'Unavailable', timeout: typeof value.timeout === 'number' ? value.timeout : 30_000,
    source: value.source === 'upload' ? 'upload' : 'agent', advanced: {}, metrics, summary, screenshot,
    hasVideo: value.hasVideo === true, sample: value.sample === true || summary?.provenance === 'illustrative',
    artifactSource: { baseUrl: local + 'artifacts/', files,
      ...(value.artifactSource.zipUrl === api + 'download' ? { zipUrl: local + 'download' } : {}) } } as TelescopeResult;
}
