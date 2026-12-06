import { afterEach, describe, expect, it, vi } from 'vitest';

import { createControllerTelemetry } from '../src/localTelemetry.js';

const settings = {
  TELESCOPE_CONTROLLER_OTEL_ENDPOINT: 'http://127.0.0.1:4318',
  TELESCOPE_CONTROLLER_OTEL_KEY: 'collector-credential',
};

describe('local controller OTLP', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('requires explicit exporter configuration and avoids sending credentials openly', () => {
    expect(createControllerTelemetry({})).toBeUndefined();
    for (const endpoint of [
      'http://collector.example',
      'https://user:password@collector.example',
      'https://collector.example?token=secret',
    ]) {
      expect(
        createControllerTelemetry({
          ...settings,
          TELESCOPE_CONTROLLER_OTEL_ENDPOINT: endpoint,
        }),
      ).toBeUndefined();
    }
    expect(
      createControllerTelemetry({
        ...settings,
        TELESCOPE_CONTROLLER_OTEL_KEY: 'invalid\nheader',
      }),
    ).toBeUndefined();
  });

  it('links an authorized parent and only exports fixed route and job metadata', () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response());
    vi.stubGlobal('fetch', request);
    const telemetry = createControllerTelemetry(settings)!;
    const traceId = 'c'.repeat(32);
    const parentSpanId = 'b'.repeat(16);
    const finish = telemetry.startRequest(
      '/api/local/results/private-capture/path.har',
      'GET',
      `00-${traceId}-${parentSpanId}-01`,
    );
    finish!(200);
    telemetry.startTest('chromium')('passed');
    telemetry.startTest('unknown-untrusted-browser-value')('failed');

    expect(request).toHaveBeenCalledTimes(3);
    const [endpoint, options] = request.mock.calls[0];
    expect(String(endpoint)).toBe('http://127.0.0.1:4318/v1/traces');
    expect(options).toMatchObject({
      redirect: 'error',
      headers: {
        'x-corridora-key': 'collector-credential',
        'x-corridora-ingest-source': 'service_trace',
      },
    });
    const [resource] = JSON.parse(String(options?.body)).resourceSpans;
    expect(resource.resource.attributes).toContainEqual({
      key: 'service.name',
      value: { stringValue: 'corridora-telescope-controller' },
    });
    const [span] = resource.scopeSpans[0].spans;
    expect(span).toMatchObject({
      name: 'GET /api/local/results',
      kind: 2,
      traceId,
      parentSpanId,
    });
    expect(BigInt(span.startTimeUnixNano)).toBeGreaterThan(
      BigInt(Date.now() - 10_000) * 1_000_000n,
    );
    expect(String(options?.body)).not.toMatch(
      /private-capture|path\.har|collector-credential/,
    );
    expect(request.mock.calls[1][1]?.body).toContain('telescope.test.run');
    expect(request.mock.calls[2][1]?.body).not.toContain(
      'unknown-untrusted-browser-value',
    );
  });

  it('does not record unknown routes or a valid unsampled trace', () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response());
    vi.stubGlobal('fetch', request);
    const telemetry = createControllerTelemetry(settings)!;
    expect(telemetry.startRequest('/unbounded/route', 'GET')).toBeUndefined();
    telemetry.startRequest(
      '/api/local/jobs/private-id',
      'GET',
      `00-${'b'.repeat(32)}-${'a'.repeat(16)}-00`,
    )!(200);
    expect(request).not.toHaveBeenCalled();
  });
});
