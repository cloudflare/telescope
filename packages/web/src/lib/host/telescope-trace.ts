import type { Span } from '@corridora/design-system/types.ts';
import type { TelescopeResult } from './telescope-result.ts';

export function telescopeTraceResource(result: Pick<TelescopeResult, 'id' | 'traceId' | 'artifactSource'>, workspace?: string): string | null {
  if (!result.traceId || !/^(?!0{32}$)[a-f0-9]{32}$/i.test(result.traceId)) return null;
  const base = result.artifactSource?.baseUrl;
  const identity = encodeURIComponent(result.id);
  if (base && new RegExp(`^/api/cbt/(?:workspaces/[a-f0-9-]+/)?tests/${identity}/artifacts/$`).test(base)) return base.replace(/artifacts\/$/, 'trace');
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(result.id)) return null;
  return `/api/cbt/${workspace ? `workspaces/${encodeURIComponent(workspace)}/` : ''}tests/${identity}/trace`;
}

function nanoseconds(value: string): bigint {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})?$/.exec(value);
  if (!match) throw new Error('Invalid span timestamp.');
  const millis = Date.parse(`${match[1]}T${match[2]}${match[4] || 'Z'}`);
  if (!Number.isFinite(millis)) throw new Error('Invalid span timestamp.');
  return BigInt(millis) * 1_000_000n + BigInt((match[3] ?? '').padEnd(9, '0'));
}

/** Validate the existing trace API contract before passing data to the shared explorer. */
export function telescopeTraceSpans(value: unknown, traceId: string): { spans: Span[]; partial: boolean } {
  const object = (item: unknown): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item);
  if (!object(value) || value.trace_id !== traceId.toLowerCase() || !Array.isArray(value.spans) || value.spans.length > 2000 || !object(value.meta)) throw new Error('The associated trace response is invalid.');
  const rows = value.spans;
  const ids = new Set<string>();
  const parsed = rows.map(row => {
    if (!object(row) || row.trace_id !== traceId.toLowerCase() || typeof row.span_id !== 'string'
      || !/^(?!0{16}$)[a-f0-9]{16}$/i.test(row.span_id) || ids.has(row.span_id.toLowerCase())
      || typeof row.timestamp !== 'string' || typeof row.duration_ns !== 'string' || !/^\d{1,20}$/.test(row.duration_ns)
      || typeof row.name !== 'string' || typeof row.service_name !== 'string') throw new Error('The associated trace contains an invalid span.');
    ids.add(row.span_id.toLowerCase());
    return { row, time: nanoseconds(row.timestamp), duration: Number(BigInt(row.duration_ns)) / 1_000_000 };
  });
  const origin = parsed.reduce((first, item) => item.time < first ? item.time : first, parsed[0]?.time ?? 0n);
  const attributes = (item: unknown): Record<string, string> => object(item)
    ? Object.fromEntries(Object.entries(item).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {};
  const spans = parsed.map(({ row, time, duration }): Span => ({ id: String(row.span_id).toLowerCase(),
    name: String(row.name), service: String(row.service_name), start: Number(time - origin) / 1_000_000, duration,
    traceId: traceId.toLowerCase(), timestamp: String(row.timestamp), kind: String(row.kind ?? ''),
    ...(typeof row.parent_span_id === 'string' && /^(?!0{16}$)[a-f0-9]{16}$/i.test(row.parent_span_id) ? { parentId: row.parent_span_id.toLowerCase() } : {}),
    status: row.status_code === 'ERROR' ? 'critical' : row.status_code === 'OK' ? 'good' : 'neutral',
    attributes: attributes(row.attributes), resourceAttributes: attributes(row.resource_attributes),
  }));
  return { spans, partial: value.partial === true || spans.some(span => !!span.parentId && !ids.has(span.parentId)) };
}
