export interface AdminListOptions {
  defaultLimit?: number;
  maxLimit?: number;
  maxOffset?: number;
  offsetKey?: string;
  selectionKey?: string;
  /** Only declared values are exposed to loaders; unsupported filters stay empty. */
  filters?: Record<string, readonly string[]>;
  sorts?: readonly string[];
  defaultSort?: string;
}

export interface AdminListState {
  limit: number;
  offset: number;
  filters: Record<string, string>;
  sort: string | null;
  direction: 'asc' | 'desc';
  selected: string | null;
}

export type AdminQueryOperation = 'filter' | 'sort' | 'page' | 'selection' | 'refresh';
export interface AdminQueryKeys {
  offsetKeys?: readonly string[];
  selectionKeys?: readonly string[];
}

const MAX_LIMIT = 100;
const MAX_OFFSET = 100_000;

function integer(value: string | null, positive: boolean): number | null {
  if (value === null || !(positive ? /^[1-9]\d*$/ : /^\d*$/).test(value) || !value) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function optionInteger(value: number | undefined, fallback: number, maximum: number, minimum: number) {
  return value !== undefined && Number.isSafeInteger(value) && value >= minimum
    ? Math.min(value, maximum) : fallback;
}

/** Parse only a page's declared query capabilities before building API requests. */
export function resolveAdminList(params: URLSearchParams, options: AdminListOptions = {}): AdminListState {
  const maxLimit = optionInteger(options.maxLimit, MAX_LIMIT, MAX_LIMIT, 1);
  const maxOffset = optionInteger(options.maxOffset, MAX_OFFSET, MAX_OFFSET, 0);
  const defaultLimit = optionInteger(options.defaultLimit, Math.min(50, maxLimit), maxLimit, 1);
  const supportedSorts = options.sorts ?? [];
  const requestedSort = params.get('sort');
  const fallbackSort = options.defaultSort && supportedSorts.includes(options.defaultSort) ? options.defaultSort : null;
  return {
    limit: Math.min(integer(params.get('limit'), true) ?? defaultLimit, maxLimit),
    offset: Math.min(integer(params.get(options.offsetKey ?? 'offset'), false) ?? 0, maxOffset),
    filters: Object.fromEntries(Object.entries(options.filters ?? {}).map(([key, values]) => {
      const value = params.get(key);
      return [key, value !== null && values.includes(value) ? value : ''];
    })),
    sort: requestedSort !== null && supportedSorts.includes(requestedSort) ? requestedSort : fallbackSort,
    direction: params.get('direction') === 'desc' ? 'desc' : 'asc',
    selected: params.get(options.selectionKey ?? 'selected')?.trim() || null,
  };
}

/** Return a fresh query string while retaining unrelated organization/time scope. */
export function updateAdminParams(
  current: URLSearchParams,
  operation: AdminQueryOperation,
  changes: Record<string, string | null | undefined>,
  { offsetKeys = ['offset'], selectionKeys = ['selected'] }: AdminQueryKeys = {},
): URLSearchParams {
  const params = new URLSearchParams(current);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === '') params.delete(key);
    else params.set(key, value);
  }
  // Action names are transport state, not bookmarkable list context.
  for (const key of [...params.keys()]) if (key.startsWith('/')) params.delete(key);
  if (operation === 'filter' || operation === 'sort') {
    for (const key of offsetKeys) params.delete(key);
    for (const key of selectionKeys) params.delete(key);
  } else if (operation === 'page') {
    for (const key of selectionKeys) params.delete(key);
  }
  return params;
}

export function adminPageHref(pathname: string, current: URLSearchParams, offset: number, offsetKey = 'offset'): string {
  const bounded = Number.isSafeInteger(offset) && offset > 0 ? Math.min(offset, MAX_OFFSET) : 0;
  const params = updateAdminParams(current, 'page', { [offsetKey]: bounded ? String(bounded) : null });
  return `${pathname}${params.size ? `?${params}` : ''}`;
}
