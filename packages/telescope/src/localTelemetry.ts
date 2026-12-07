import { randomBytes } from 'node:crypto';

import { BrowserConfig } from './browsers.js';
import type { LocalJobStatus } from './types.js';

const SERVICE_NAME = 'corridora-telescope-controller';
const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;
const TRACE_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'DELETE'];
const LOOPBACK_HOSTS = ['127.0.0.1', '[::1]', 'localhost'];
const LOCAL_ROUTE =
  /^\/api\/local\/(jobs|results|definitions|scripts|session|import)(?:\/|$)/;

function timestamp(): string {
  const micros = Math.floor(
    (performance.timeOrigin + performance.now()) * 1000,
  );
  return (BigInt(micros) * 1000n).toString();
}

function attributes(values: Record<string, string | number>) {
  return Object.entries(values).map(([key, value]) => ({
    key,
    value:
      typeof value === 'number'
        ? { intValue: String(value) }
        : { stringValue: value },
  }));
}

/** Create an opt-in exporter for the local controller's bounded metadata. */
export function createControllerTelemetry(environment: NodeJS.ProcessEnv) {
  const rawEndpoint = environment.TELESCOPE_CONTROLLER_OTEL_ENDPOINT?.trim();
  const key = environment.TELESCOPE_CONTROLLER_OTEL_KEY?.trim();
  if (!rawEndpoint || !key || !/^[\x21-\x7e]+$/.test(key)) return undefined;

  let endpoint: URL;
  try {
    endpoint = new URL(rawEndpoint);
  } catch {
    return undefined;
  }
  if (
    (endpoint.protocol !== 'https:' &&
      !(
        endpoint.protocol === 'http:' &&
        LOOPBACK_HOSTS.includes(endpoint.hostname)
      )) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    return undefined;
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/v1/traces`;
  const headers = {
    'content-type': 'application/json',
    'x-corridora-key': key,
    'x-corridora-ingest-source': 'service_trace',
  };

  let pending = 0;
  function start(name: string, kind: 1 | 2, traceparent?: string) {
    const match = traceparent ? TRACEPARENT.exec(traceparent) : null;
    const parent =
      match && !/^0+$/.test(match[1]) && !/^0+$/.test(match[2]) ? match : null;
    if (parent && (Number.parseInt(parent[3], 16) & 1) === 0) return undefined;
    const traceId = parent?.[1] ?? randomBytes(16).toString('hex');
    const spanId = randomBytes(8).toString('hex');
    const startTimeUnixNano = timestamp();
    return (values: Record<string, string | number>, failed: boolean): void => {
      // Drop spans under collector pressure instead of building a queue in the runner.
      if (pending >= 16) return;
      const body = JSON.stringify({
        resourceSpans: [
          {
            resource: {
              attributes: attributes({
                'service.name': SERVICE_NAME,
                'service.namespace': 'corridora',
              }),
            },
            scopeSpans: [
              {
                scope: { name: '@corridora/cross-browser-test.agent/local-controller' },
                spans: [
                  {
                    name,
                    kind,
                    traceId,
                    spanId,
                    ...(parent && { parentSpanId: parent[2] }),
                    startTimeUnixNano,
                    endTimeUnixNano: timestamp(),
                    attributes: attributes({
                      ...values,
                      'ingest.source': 'service_trace',
                    }),
                    ...(failed && { status: { code: 2 } }),
                  },
                ],
              },
            ],
          },
        ],
      });
      pending++;
      void fetch(endpoint, {
        method: 'POST',
        headers: {
          ...headers,
          traceparent: `00-${traceId}-${spanId}-01`,
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(2000),
      })
        .then(response => response.body?.cancel())
        .catch(() => undefined)
        .finally(() => {
          pending--;
        });
    };
  }

  return {
    startRequest(pathname: string, method: string, traceparent?: string) {
      const local = LOCAL_ROUTE.exec(pathname);
      const route = local
        ? `/api/local/${local[1]}`
        : pathname === '/health'
          ? '/health'
          : undefined;
      if (!route || !TRACE_METHODS.includes(method)) return undefined;
      const finish = start(`${method} ${route}`, 2, traceparent);
      return (status: number) =>
        finish?.(
          {
            'http.method': method,
            'http.route': route,
            'http.response.status_code': status,
          },
          status >= 500,
        );
    },
    startTest(browser?: string) {
      const finish = start('telescope.test.run', 1);
      const safeBrowser =
        browser && Object.hasOwn(BrowserConfig.browserConfigs, browser)
          ? browser
          : 'unknown';
      return (
        outcome: Extract<LocalJobStatus, 'passed' | 'failed' | 'cancelled'>,
      ) =>
        finish?.(
          {
            'telescope.test.outcome': outcome,
            'telescope.browser': safeBrowser,
          },
          outcome === 'failed',
        );
    },
  };
}
