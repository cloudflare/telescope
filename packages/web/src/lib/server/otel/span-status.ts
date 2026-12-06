const OTLP_STATUS_CODE_ERROR = 2 as const;

export interface OtlpSpanStatus {
  code: typeof OTLP_STATUS_CODE_ERROR;
  message?: string;
}

export type HttpSpanKind = "client" | "server";

function errorMessage(error: unknown): string | undefined {
  if (error === undefined) return undefined;
  if (error instanceof Error) return error.message || error.name || undefined;
  const message = String(error);
  return message || undefined;
}

/**
 * Map HTTP/exception outcomes to OTLP Span.status.
 *
 * Successful spans omit status, which is OTLP UNSET. HTTP 4xx is an error for
 * CLIENT spans but not generic SERVER spans; HTTP 5xx is an error for both.
 */
export function otlpSpanStatus(
  kind: HttpSpanKind,
  statusCode?: number,
  error?: unknown,
  failed = false,
): OtlpSpanStatus | undefined {
  const hasRecordedError = failed || error !== undefined;
  const hasHttpError =
    Number.isFinite(statusCode) && (kind === "client" ? statusCode! >= 400 : statusCode! >= 500);
  if (!hasRecordedError && !hasHttpError) return undefined;

  const message = hasRecordedError ? errorMessage(error) : undefined;
  return message ? { code: OTLP_STATUS_CODE_ERROR, message } : { code: OTLP_STATUS_CODE_ERROR };
}
