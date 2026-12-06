// Snapshot of the shared managed CBT contract; keep changes synchronized.
export interface TelescopeCustomMetricValue {
  id: string;
  name: string;
  revision: number | null;
  sourceHash?: string;
  source: "cbt" | "webpagetest";
  type: string;
  scope: string;
  step?: string;
  unit?: string;
  status: string;
  reason?: string;
  value?: unknown;
  run?: number;
  view?: "first" | "repeat";
}
/** Inert result data only: reading a saved or imported metric never executes its source. */
export function readTelescopeCustomMetrics(value: unknown): TelescopeCustomMetricValue[] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const document = value as Record<string, unknown>;
  if (
    document.version !== 1 ||
    !["cbt", "webpagetest"].includes(String(document.source)) ||
    !Array.isArray(document.results) ||
    document.results.length > 20
  )
    return null;
  const result: TelescopeCustomMetricValue[] = [];
  const text = (item: unknown, max: number): item is string =>
    typeof item === "string" && item.length <= max && [...item].every(character => character >= ' ' && character !== '\x7f');
  for (const raw of document.results) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const metric = raw as Record<string, unknown>;
    if (
      !text(metric.id, 64) ||
      !/^[A-Za-z][A-Za-z0-9_-]*$/.test(metric.id) ||
      result.some((item) => item.id === metric.id) ||
      !text(metric.name, 120) ||
      !text(metric.type, 32) ||
      !text(metric.scope, 32) ||
      (metric.revision !== null &&
        (!Number.isInteger(metric.revision) || Number(metric.revision) < 1)) ||
      !["success", "null", "unavailable", "error", "timeout", "cancelled", "running"].includes(
        String(metric.status),
      ) ||
      (metric.unit !== undefined && !text(metric.unit, 32)) ||
      (metric.reason !== undefined && !text(metric.reason, 128)) ||
      (metric.sourceHash !== undefined &&
        (typeof metric.sourceHash !== "string" || !/^[a-f0-9]{64}$/.test(metric.sourceHash))) ||
      (metric.step !== undefined &&
        (!text(metric.step, 64) || !/^[A-Za-z0-9_-]+$/.test(metric.step)))
    )
      return null;
    if (metric.value !== undefined) {
      try {
        const encoded = JSON.stringify(metric.value, (_key, item: unknown) => {
          if (typeof item === "number" && !Number.isFinite(item)) throw new Error("non-finite");
          return item;
        });
        if (!encoded || new TextEncoder().encode(encoded).length > 16_384) return null;
      } catch {
        return null;
      }
    }
    result.push({
      id: metric.id,
      name: metric.name,
      revision: metric.revision as number | null,
      source: document.source as TelescopeCustomMetricValue["source"],
      type: metric.type,
      scope: metric.scope,
      status: String(metric.status),
      ...(metric.sourceHash ? { sourceHash: metric.sourceHash as string } : {}),
      ...(metric.step ? { step: metric.step as string } : {}),
      ...(metric.unit !== undefined ? { unit: metric.unit as string } : {}),
      ...(metric.reason ? { reason: metric.reason as string } : {}),
      ...(metric.value !== undefined ? { value: metric.value } : {}),
      ...(Number.isInteger(metric.run ?? document.run) && Number(metric.run ?? document.run) >= 1
        ? { run: Number(metric.run ?? document.run) }
        : {}),
      ...(["first", "repeat"].includes(String(metric.view ?? document.view))
        ? { view: (metric.view ?? document.view) as "first" | "repeat" }
        : {}),
    });
  }
  return result;
}

/** Validate the private scalar index, whose rows can span several captured steps. */
export function readTelescopeCustomMetricIndex(
  value: unknown,
): TelescopeCustomMetricValue[] | null {
  if (!Array.isArray(value) || value.length > 440) return null;
  const rows: TelescopeCustomMetricValue[] = [];
  const keys = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const source = (item as Record<string, unknown>).source;
    const parsed = readTelescopeCustomMetrics({ version: 1, source, results: [item] });
    if (!parsed) return null;
    const row = parsed[0],
      key = `${row.step ?? ""}/${row.id}`;
    if (keys.has(key)) return null;
    keys.add(key);
    rows.push(row);
  }
  return rows;
}
