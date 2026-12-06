import type { TelescopePendingTestsPage } from './telescope-pending-tests.ts';
import type { AdminResource } from './admin-data.ts';
import type { TelescopeResult } from './telescope-result.ts';
import type { TelescopeCaptureSummary, TelescopeLegacyMetrics } from './telescope-summary.ts';
import { telescopeWorkspaceHref, telescopeWorkspaceQuery, type TelescopeWorkspace } from './telescope-workspace.ts';

export interface TelescopeHistoryRun {
  id: string;
  name: string;
  url: string;
  capturedAt: string;
  browser: string;
  browserVersion?: string;
  location: string;
  status: string;
  traceId?: string | null;
  metrics?: TelescopeLegacyMetrics;
  summary?: TelescopeCaptureSummary;
  sample?: boolean;
  isPublic?: true;
  visibilityRevision?: number;
}

export interface TelescopeHistoryPage<Run = TelescopeHistoryRun> {
  runs: Run[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface TelescopeUnsuccessfulRun {
  id: string;
  location: string;
  url: string;
  browser: string;
  name: string | null;
  createdAt: string;
  finishedAt: string;
  status: 'failed' | 'cancelled';
  runNumber: number | null;
}

export interface TelescopeExperienceResult extends TelescopeResult {
  traceId?: string | null;
  location?: string;
  isPublic?: true;
}

export interface TelescopeHistoryQuery {
  search: string;
  browser: string;
  status: string;
  limit: number;
  offset: number;
  runOffset: number;
  workspace?: string;
}

export interface ExperienceTelescopeData {
  pendingTests?: AdminResource<TelescopePendingTestsPage>;
  history: AdminResource<TelescopeHistoryPage>;
  runHistory: AdminResource<TelescopeHistoryPage<TelescopeUnsuccessfulRun>> | null;
  result: AdminResource<TelescopeExperienceResult> | null;
  userId: string;
  query: TelescopeHistoryQuery;
  workspaces?: TelescopeWorkspace[];
  publicResultHref?: string;
}

export const TELESCOPE_HISTORY_PATH = '/rum/cbt';
export const TELESCOPE_RESULTS_PATH = '/cbt/results';
export type TelescopeHistoryPath = typeof TELESCOPE_HISTORY_PATH | typeof TELESCOPE_RESULTS_PATH;

export function telescopeHistoryQuery(params: URLSearchParams, pageSize = 20): TelescopeHistoryQuery {
  const text = (key: string, maximum: number) => {
    const value = (params.get(key) ?? '').trim();
    if (params.getAll(key).length > 1 || value.length > maximum || /[\u0000-\u001f\u007f]/.test(value))
      throw Object.assign(new Error(`Choose a valid Telescope ${key}.`), { status: 400 });
    return value;
  };
  const number = (key: string, fallback: number, minimum: number, maximum: number) => {
    const value = text(key, 10);
    if (!value) return fallback;
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < minimum || Number(value) > maximum)
      throw Object.assign(new Error(`Choose a valid Telescope ${key}.`), { status: 400 });
    return Number(value);
  };
  const workspace = telescopeWorkspaceQuery(params);
  return { search: text('search', 256), browser: text('browser', 80), status: text('status', 40),
    limit: number('limit', Math.max(1, Math.min(100, pageSize)), 1, 100), offset: number('offset', 0, 0, 1_000_000),
    runOffset: number('run_offset', 0, 0, 1_000_000), ...(workspace ? { workspace } : {}) };
}

export function telescopeHistoryHref(query: TelescopeHistoryQuery, offset = query.offset, historyPath: TelescopeHistoryPath = TELESCOPE_HISTORY_PATH): string {
  const params = new URLSearchParams();
  for (const key of ['search', 'browser', 'status'] as const) if (query[key]) params.set(key, query[key]);
  params.set('limit', String(query.limit));
  if (offset) params.set('offset', String(offset));
  if (query.runOffset) params.set('run_offset', String(query.runOffset));
  if (query.workspace) params.set('workspace', query.workspace);
  return `${historyPath}?${params}`;
}

export function telescopeResultHref(id: string, historyPath: TelescopeHistoryPath = TELESCOPE_HISTORY_PATH,
  workspace?: string, ownerView = false): string {
  const path = `${historyPath}/${encodeURIComponent(id)}`;
  return ownerView && historyPath === TELESCOPE_RESULTS_PATH && !workspace
    ? path + '?view=owner' : telescopeWorkspaceHref(path, workspace);
}

/** Invalid or uncaptured trace identities must never produce a trace destination. */
export function telescopeTraceHref(traceId: string | null | undefined): string | null {
  return typeof traceId === 'string' && /^(?:[a-f0-9]{16}|[a-f0-9]{32})$/i.test(traceId) && !/^0+$/.test(traceId)
    ? `/observe/traces/${traceId.toLowerCase()}` : null;
}
