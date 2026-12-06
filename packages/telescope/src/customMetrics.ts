import { createHash, randomUUID } from 'node:crypto';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { applyManagedNetwork } from './managedNetwork.js';
import type { LaunchOptions, TelescopeCustomMetric } from './types.js';

const DEADLINE = 2000;
const MAX_OUTPUT = 16_384;

/** Collects bounded browser-only values after native evidence has been frozen. */
export async function collectCustomMetrics(
  page: Page,
  options: LaunchOptions,
  directory: string,
  scope: 'step' | 'view',
  step?: string,
  viewEnd = false,
): Promise<void> {
  const definitions =
    options.customMetrics?.filter(
      metric => metric.scope === scope || (viewEnd && metric.scope === 'view'),
    ) ?? [];
  if (!definitions.length) return;
  const results: Record<string, unknown>[] = [];
  const documentUrl = page.url();
  const startedAt = new Date().toISOString();
  const run = options.managedContext?.run ?? 1;
  const view =
    options.repeatView && Number(step) > 1 + (options.scriptSteps?.length ?? 0)
      ? 'repeat'
      : 'first';
  const file = path.join(directory, 'custom-metrics.json');
  const persist = (): void => {
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(
        temporary,
        JSON.stringify({
          version: 1,
          source: 'cbt',
          scope,
          step,
          run,
          view,
          startedAt,
          phase: 'after-native-capture',
          dataObjects: {
            requests: false,
            bodies: false,
            accessibility: false,
            cookies: false,
            dns: false,
          },
          results,
        }),
        { flag: 'wx', mode: 0o600 },
      );
      renameSync(temporary, file);
    } finally {
      rmSync(temporary, { force: true });
    }
  };
  // Offline mode blocks new network access without disabling the HTTP cache,
  // which must remain warm for repeat views. Service workers are blocked at launch.
  await page.context().setOffline(true);
  try {
    for (const definition of definitions) {
      const entry: Record<string, unknown> = {
        id: definition.id,
        name: definition.name,
        revision: definition.revision,
        type: definition.type,
        unit: definition.unit,
        scope: definition.scope,
        step,
        kind: definition.kind,
        sourceHash: createHash('sha256')
          .update(JSON.stringify(definition))
          .digest('hex'),
        status: 'running',
      };
      results.push(entry);
      persist();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let session:
        | Awaited<ReturnType<ReturnType<Page['context']>['newCDPSession']>>
        | undefined;
      try {
        options.signal?.throwIfAborted();
        if (page.isClosed()) throw new Error('unavailable');
        try {
          session = await page.context().newCDPSession(page);
        } catch {
          /* Firefox/WebKit use target closure on timeout. */
        }
        const data = {
          definition,
          parameters: Object.fromEntries(
            Object.entries(options.parameters ?? {}).map(([key, param]) => [
              key,
              param.value,
            ]),
          ),
          maximum: MAX_OUTPUT,
        };
        const evaluation = page.evaluate(
          async ({ definition: metric, parameters, maximum }) => {
            let value: unknown;
            const original = console.log;
            try {
              if (metric.kind === 'user-timing') {
                const timing = performance
                  .getEntriesByName(metric.source)
                  .at(-1);
                value = timing
                  ? timing.entryType === 'measure'
                    ? timing.duration
                    : timing.startTime
                  : undefined;
              } else if (metric.kind === 'page-value') {
                if (
                  !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(
                    metric.source,
                  )
                )
                  return { status: 'error', reason: 'invalid-property-path' };
                let current: unknown = window;
                for (const key of metric.source.split('.')) {
                  if (['__proto__', 'prototype', 'constructor'].includes(key))
                    return { status: 'error', reason: 'invalid-property-path' };
                  current =
                    current &&
                    (typeof current === 'object' ||
                      typeof current === 'function')
                      ? (current as Record<string, unknown>)[key]
                      : undefined;
                }
                value = current;
              } else {
                // Function compilation happens exclusively in the tested page, never in Node.
                console.log = () => undefined;
                const evaluate = new Function(
                  'parameters',
                  '"use strict";\n' + metric.source,
                ) as (parameters: Record<string, unknown>) => unknown;
                value = await evaluate(parameters);
              }
              if (value === undefined)
                return { status: 'unavailable', reason: 'undefined-value' };
              if (value === null) return { status: 'null', value: null };
              if (typeof value === 'number' && !Number.isFinite(value))
                return { status: 'error', reason: 'non-finite-value' };
              if (metric.type !== 'json' && typeof value !== metric.type)
                return { status: 'error', reason: 'type-mismatch' };
              let json: string | undefined;
              try {
                json = JSON.stringify(value, (_key, item: unknown) => {
                  if (typeof item === 'number' && !Number.isFinite(item))
                    throw new Error('non-finite');
                  return item;
                });
              } catch {
                return { status: 'error', reason: 'invalid-json-value' };
              }
              if (
                json === undefined ||
                new TextEncoder().encode(json).length > maximum
              )
                return { status: 'error', reason: 'output-limit' };
              return { status: 'success', json };
            } catch {
              return { status: 'error', reason: 'evaluation-failed' };
            } finally {
              console.log = original;
            }
          },
          data,
        );
        // Parent-side timer interrupts synchronous loops as well as unresolved promises.
        const outcome = await Promise.race([
          evaluation,
          new Promise<{ status: 'timeout'; reason: string }>(resolve => {
            timer = setTimeout(() => {
              resolve({ status: 'timeout', reason: 'deadline-exceeded' });
              if (session)
                void session
                  .send('Runtime.terminateExecution')
                  .catch(() => page.close().catch(() => undefined));
              else void page.close().catch(() => undefined);
            }, DEADLINE);
          }),
        ]);
        if ('json' in outcome && typeof outcome.json === 'string')
          Object.assign(entry, {
            status: outcome.status,
            value: JSON.parse(outcome.json) as unknown,
          });
        else Object.assign(entry, outcome);
        if (page.url() !== documentUrl)
          Object.assign(entry, {
            status: 'error',
            reason: 'document-changed',
            value: undefined,
          });
      } catch {
        Object.assign(entry, {
          status: options.signal?.aborted ? 'cancelled' : 'error',
          reason: 'page-unavailable',
        });
      } finally {
        if (timer) clearTimeout(timer);
        if (session) void session.detach().catch(() => undefined);
        persist();
      }
    }
  } finally {
    await page
      .context()
      .setOffline(false)
      .catch(() => undefined);
    if (!page.isClosed()) await applyManagedNetwork(page, options);
  }
}

/** A definition fingerprint can be compared without publishing executable source. */
export function customMetricFingerprint(metric: TelescopeCustomMetric): string {
  return createHash('sha256').update(JSON.stringify(metric)).digest('hex');
}
