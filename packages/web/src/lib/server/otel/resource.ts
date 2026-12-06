const IDENTITY_RESOURCE_KEYS = [
  "service.namespace",
  "service.version",
  "deployment.environment.name",
  "service.instance.id",
  "host.id",
  "host.name",
] as const;

export interface OtlpStringAttr {
  key: string;
  value: { stringValue: string };
}

export function stringAttr(key: string, value: string): OtlpStringAttr {
  return { key, value: { stringValue: value } };
}

export function numberAttr(key: string, value: number):
  { key: string; value: { intValue: string } | { doubleValue: number } } {
  return { key, value: Number.isSafeInteger(value) ? { intValue: String(value) } : { doubleValue: value } };
}

/**
 * Parse the standard OTEL_RESOURCE_ATTRIBUTES key=value list.
 * Commas and equals signs inside keys/values must be percent encoded. Per the
 * OpenTelemetry resource SDK contract, one malformed entry discards the whole
 * environment value rather than exporting a partial resource identity.
 */
export function parseOtelResourceAttributes(
  raw = process.env.OTEL_RESOURCE_ATTRIBUTES,
): Record<string, string> {
  if (!raw?.trim()) return {};

  const attributes: Record<string, string> = {};
  for (const entry of raw.split(",")) {
    const pair = entry.trim();
    const separator = pair.indexOf("=");
    if (separator <= 0 || separator !== pair.lastIndexOf("=")) return {};

    try {
      const key = decodeURIComponent(pair.slice(0, separator).trim()).trim();
      const value = decodeURIComponent(pair.slice(separator + 1).trim());
      if (!key) return {};
      attributes[key] = value;
    } catch {
      return {};
    }
  }
  return attributes;
}

function nonEmpty(value: string | undefined): string {
  return value?.trim() ?? "";
}

/**
 * Build the resource identity shared by custom SERVER and CLIENT exporters.
 * OTEL_SERVICE_NAME keeps its standard highest precedence, followed by the
 * existing explicit API fallback, OTEL_RESOURCE_ATTRIBUTES, then a caller
 * default such as the CLIENT exporter's historical "unknown".
 */
export function resourceAttributes(
  serviceFallback: string | undefined,
  defaultServiceName = "",
): OtlpStringAttr[] {
  const configured = parseOtelResourceAttributes();
  const serviceName =
    nonEmpty(process.env.OTEL_SERVICE_NAME) ||
    nonEmpty(serviceFallback) ||
    nonEmpty(configured["service.name"]) ||
    nonEmpty(defaultServiceName);
  const attributes = [stringAttr("service.name", serviceName)];

  for (const key of IDENTITY_RESOURCE_KEYS) {
    const value =
      nonEmpty(configured[key]) ||
      (key === "service.instance.id" ? nonEmpty(process.env.HOSTNAME) : "");
    if (value) attributes.push(stringAttr(key, value));
  }
  return attributes;
}
