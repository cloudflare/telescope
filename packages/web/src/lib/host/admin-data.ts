export type AdminResourceStatus =
  | 'ready'
  | 'empty'
  | 'needs-organization'
  | 'forbidden'
  | 'not-found'
  | 'unavailable';

export interface AdminResource<T> {
  status: AdminResourceStatus;
  data: T | null;
  message: string;
  partial: boolean;
  statusCode: number;
}

export interface AdminResourceOptions<T> {
  load: (signal: AbortSignal) => Promise<T>;
  signal?: AbortSignal;
  requiresOrganization?: boolean;
  organizationId?: string | null;
  canRead?: boolean;
  empty?: (data: T) => boolean;
  partial?: (data: T) => boolean;
}

/** Reject promptly even when an adapter has not yet adopted signal cancellation. */
function abortable<T>(load: (signal: AbortSignal) => Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const aborted = () => {
      signal.removeEventListener('abort', aborted);
      reject(signal.reason);
    };
    signal.addEventListener('abort', aborted, { once: true });
    Promise.resolve().then(() => {
      signal.throwIfAborted();
      return load(signal);
    }).then(data => {
      signal.removeEventListener('abort', aborted);
      if (signal.aborted) reject(signal.reason);
      else resolve(data);
    }, cause => {
      signal.removeEventListener('abort', aborted);
      reject(signal.aborted ? signal.reason : cause);
    });
  });
}

/**
 * Keep authorization, missing scope, empty results and failed requests distinct.
 * Page adapters own response validation and the meaning of empty/partial data.
 */
export async function loadAdminResource<T>(options: AdminResourceOptions<T>): Promise<AdminResource<T>> {
  const signal = options.signal ?? new AbortController().signal;
  signal.throwIfAborted();
  if (options.canRead === false) {
    return { status: 'forbidden', data: null, message: 'You do not have access to this page.', partial: false, statusCode: 403 };
  }
  if (options.requiresOrganization && !options.organizationId?.trim()) {
    return { status: 'needs-organization', data: null, message: 'Choose an organization to continue.', partial: false, statusCode: 200 };
  }
  try {
    const data = await abortable(options.load, signal);
    signal.throwIfAborted();
    const partial = options.partial?.(data) ?? false;
    // An incomplete response cannot establish that there are no matching records.
    const empty = !partial && (options.empty?.(data) ?? false);
    signal.throwIfAborted();
    return {
      status: empty ? 'empty' : 'ready', data, partial, statusCode: 200,
      message: partial ? 'Some results are unavailable. The returned data is partial.'
        : empty ? 'No records match the selected filters.' : '',
    };
  } catch (cause) {
    signal.throwIfAborted();
    const error = cause && typeof cause === 'object' ? cause as { status?: unknown; message?: unknown } : null;
    const statusCode = typeof error?.status === 'number' && Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
      ? error.status : 503;
    const status = statusCode === 401 || statusCode === 403 ? 'forbidden'
      : statusCode === 404 ? 'not-found' : 'unavailable';
    const fallback = statusCode === 401 ? 'Sign in again to continue.'
      : status === 'forbidden' ? 'You do not have access to this page.'
        : status === 'not-found' ? 'The requested record was not found.' : 'The requested data is unavailable. Try again.';
    return {
      status, data: null, partial: false, statusCode,
      message: typeof error?.message === 'string' && error.message.trim() ? error.message : fallback,
    };
  }
}
