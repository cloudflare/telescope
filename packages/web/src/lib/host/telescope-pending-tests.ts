import { telescopeWorkspaceHref } from './telescope-workspace.ts';

export interface TelescopePendingTest {
  id: string;
  name: string | null;
  url: string;
  browser: string;
  location: string;
  locationSlug: string;
  createdAt: string;
  status: 'scheduled' | 'running' | 'uploading';
  cancelRequested: boolean;
}
export interface TelescopePendingTestsPage { runs: TelescopePendingTest[]; total: number; }

export function telescopePendingTestHref(run: Pick<TelescopePendingTest, 'id' | 'locationSlug'>, workspace?: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(run.locationSlug) || !/^[a-zA-Z0-9_-]{1,200}$/.test(run.id)) return '/cbt/locations';
  return telescopeWorkspaceHref(`/cbt/locations/${encodeURIComponent(run.locationSlug)}/runs/${encodeURIComponent(run.id)}`, workspace);
}

/** Validate the bounded workspace response before rendering names or progress links. */
export function readTelescopePendingTests(value: unknown, userId: string): TelescopePendingTestsPage {
  const object = (item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item);
  const text = (item: unknown, max: number): item is string => typeof item === 'string' && item.length <= max && !/[\u0000-\u001f\u007f]/.test(item);
  const invalid = (): never => { throw new Error('Pending tests returned invalid or mismatched workspace data.'); };
  if (!object(value) || value.userId !== userId || !Array.isArray(value.runs) || value.runs.length > 100
    || !Number.isSafeInteger(value.total) || (value.total as number) < value.runs.length) return invalid();
  const seen = new Set<string>();
  const runs = value.runs.map((run): TelescopePendingTest => {
    if (!object(run) || !text(run.id, 36) || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run.id) || seen.has(run.id)
      || run.name !== null && !text(run.name, 120) || !text(run.url, 4096) || !text(run.browser, 128)
      || !text(run.location, 256) || !text(run.locationSlug, 32) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(run.locationSlug)
      || !text(run.createdAt, 64) || !Number.isFinite(Date.parse(run.createdAt)) || typeof run.cancelRequested !== 'boolean'
      || !['scheduled', 'running', 'uploading'].includes(String(run.status))) return invalid();
    try { const url = new URL(run.url); if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return invalid(); }
    catch { return invalid(); }
    seen.add(run.id);
    return { id: run.id, name: run.name, url: run.url, browser: run.browser, location: run.location, locationSlug: run.locationSlug,
      createdAt: run.createdAt, status: run.status as TelescopePendingTest['status'], cancelRequested: run.cancelRequested };
  });
  return { runs, total: value.total as number };
}
