export interface WebPageTestMetrics {
  version: 1;
  source: 'webpagetest';
  run: number;
  view: 'first' | 'repeat';
  step: number;
  metrics: { name: string; field: string; value: number; unit: 'ms' | 'bytes' | 'score' | 'count' }[];
  warnings: string[];
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.length <= 512 && !/[\u0000-\u001f\u007f]/.test(value);
export function readWebPageTestMetrics(value: unknown): WebPageTestMetrics | null {
  if (!object(value) || value.version !== 1 || value.source !== 'webpagetest' || !['first', 'repeat'].includes(String(value.view))
    || ![value.run, value.step].every(n => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 9999)
    || !Array.isArray(value.metrics) || value.metrics.length > 32 || !Array.isArray(value.warnings) || value.warnings.length > 16
    || !value.warnings.every(text) || !value.metrics.every(row => object(row) && text(row.name) && text(row.field)
      && typeof row.value === 'number' && Number.isFinite(row.value) && row.value >= 0 && ['ms', 'bytes', 'score', 'count'].includes(String(row.unit)))) return null;
  const source = value as unknown as WebPageTestMetrics;
  return { version: 1, source: 'webpagetest', run: source.run, view: source.view, step: source.step,
    metrics: source.metrics.map(row => ({ name: row.name, field: row.field, value: row.value, unit: row.unit })), warnings: [...source.warnings] };
}
