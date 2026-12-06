export type AdminFeedback = { kind: 'success' | 'invalid' | 'conflict' | 'forbidden' | 'unavailable'; message: string };
export type AdminValidation<T> = { values: T; error?: string };
export type AdminMutationResult<T, R> =
  | { ok: true; statusCode: 200; feedback: AdminFeedback; data: R }
  | { ok: false; statusCode: number; feedback: AdminFeedback; values?: T };

/** Authorize before reading input. Failed saves retain the submitted draft and never retry. */
export async function runAdminMutation<I, T, R>(options: {
  authorize(): void | Promise<void>;
  read(): Promise<I>;
  validate(input: I): AdminValidation<T>;
  save(values: T, signal?: AbortSignal): Promise<R>;
  signal?: AbortSignal;
  successMessage: string;
}): Promise<AdminMutationResult<T, R>> {
  let values: T | undefined;
  try {
    options.signal?.throwIfAborted();
    await options.authorize();
    options.signal?.throwIfAborted();
    const input = await options.read();
    options.signal?.throwIfAborted();
    const parsed = options.validate(input);
    options.signal?.throwIfAborted();
    values = parsed.values;
    if (parsed.error) return { ok: false, statusCode: 400, values, feedback: { kind: 'invalid', message: parsed.error } };
    options.signal?.throwIfAborted();
    const data = await options.save(values, options.signal);
    options.signal?.throwIfAborted();
    return { ok: true, statusCode: 200, data, feedback: { kind: 'success', message: options.successMessage } };
  } catch (cause) {
    if (options.signal?.aborted) throw options.signal.reason;
    const status = typeof cause === 'object' && cause && 'status' in cause ? Number(cause.status) : 500;
    if (status >= 300 && status < 400) throw cause;
    const statusCode = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500;
    const kind = statusCode === 409 ? 'conflict' : statusCode === 401 || statusCode === 403 ? 'forbidden' : statusCode < 500 ? 'invalid' : 'unavailable';
    const message = kind === 'conflict' ? 'This record changed. Reload its latest version before saving your draft again.'
      : cause instanceof Error ? cause.message : 'The change could not be saved.';
    return { ok: false, statusCode, values, feedback: { kind, message } };
  }
}

/** Bind confirmation to the operation and record/revision, rather than a generic yes. */
export const hasAdminConfirmation = (form: FormData, expected: string) => !!expected && form.get('confirm') === expected;
