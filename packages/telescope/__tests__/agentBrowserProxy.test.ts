import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import playwright from 'playwright';
import { expect, test } from 'vitest';

import { startAgentBrowserProxy } from '../src/agentBrowserProxy.js';
import { launchTest } from '../src/index.js';

async function listen(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  return address.port;
}

async function close(server: Server): Promise<void> {
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await closed;
}

function connectStatus(
  proxy: string,
  host: string,
): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const connection = request(proxy, { method: 'CONNECT', path: host });
    connection.once('connect', (response, socket) => {
      socket.destroy();
      resolve(response.statusCode);
    });
    connection.once('error', reject);
    connection.end();
  });
}

test('checks every tunnel authority before connecting', async () => {
  const origin = createServer();
  const port = await listen(origin);
  const proxy = await startAgentBrowserProxy(['127.0.0.1']);
  let connections = 0;
  origin.on('connection', () => connections++);
  try {
    expect(await connectStatus(proxy.server, `127.0.0.1:${port}`)).toBe(200);
    expect(await connectStatus(proxy.server, `localhost:${port}`)).toBe(403);
    expect(connections).toBe(1);
  } finally {
    await proxy.close();
    await close(origin);
  }
});

test('rejects managed jobs before launching an unsupported browser', async () => {
  const resultsDir = await mkdtemp(path.join(tmpdir(), 'telescope-egress-'));
  try {
    const result = await launchTest({
      url: 'https://allowed.example',
      browser: 'firefox',
      allowedHosts: ['allowed.example'],
      resultsDir,
    });
    expect(result).toMatchObject({
      success: false,
      error: 'Managed agent jobs require a Chromium browser',
    });
  } finally {
    await rm(resultsDir, { recursive: true, force: true });
  }
});

test.skipIf(!existsSync(playwright.chromium.executablePath()))(
  'checks navigation and resource redirect destinations in a managed browser',
  async () => {
    let outsideRequests = 0;
    const outside = createServer((_request, response) => {
      outsideRequests++;
      response.end('Outside the host policy');
    });
    const outsidePort = await listen(outside);
    const visited: string[] = [];
    const origin = createServer((request, response) => {
      const pathname = request.url ?? '/';
      visited.push(pathname);
      if (pathname === '/start') {
        response.writeHead(302, { location: '/document' }).end();
      } else if (pathname === '/document') {
        response.writeHead(200, { 'content-type': 'text/html' }).end(`
          <!doctype html><title>Agent policy fixture</title>
          <iframe src="/resource-redirect"></iframe>
          <iframe src="/outside-redirect"></iframe>
        `);
      } else if (pathname === '/resource-redirect') {
        response.writeHead(302, { location: '/resource' }).end();
      } else if (pathname === '/outside-redirect') {
        response
          .writeHead(302, {
            location: `http://localhost:${outsidePort}/document`,
          })
          .end();
      } else {
        response.end('Allowed resource');
      }
    });
    const port = await listen(origin);
    const resultsDir = await mkdtemp(path.join(tmpdir(), 'telescope-egress-'));
    try {
      const result = await launchTest({
        url: `http://127.0.0.1:${port}/start`,
        browser: 'chromium',
        headless: true,
        allowedHosts: ['127.0.0.1'],
        agentExtra: 'TelescopePolicyTest',
        resultsDir,
      });
      expect(result, JSON.stringify(result)).toMatchObject({ success: true });
      expect(visited).toEqual(
        expect.arrayContaining([
          '/start',
          '/document',
          '/resource-redirect',
          '/resource',
          '/outside-redirect',
        ]),
      );
      expect(outsideRequests).toBe(0);
    } finally {
      await Promise.all([
        close(origin),
        close(outside),
        rm(resultsDir, { recursive: true, force: true }),
      ]);
    }
  },
  60_000,
);
