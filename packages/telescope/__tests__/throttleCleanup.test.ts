import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';

// Throttling changes the network settings of the host, so don't do it for real.
const { start, stop } = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock('@sitespeed.io/throttle', () => ({ start, stop }));

import { BrowserConfig } from '../src/browsers.js';
import { launchTest } from '../src/index.js';
import { cleanupTestDirectory } from './helpers.js';

const browser = BrowserConfig.getBrowsers()[0];
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/drop') {
      req.socket.destroy();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<h1>Hello</h1>');
  });
  await new Promise<void>(resolve => server.listen(0, resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

beforeEach(() => {
  vi.clearAllMocks();
});

test('stops network throttling when the navigation fails', async () => {
  const result = await launchTest({
    url: `${baseUrl}/drop`,
    browser,
    connectionType: 'cable',
  });

  expect(result.success).toBe(false);
  expect(start).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(1);
}, 60000);

test('stops network throttling once when the test succeeds', async () => {
  const result = await launchTest({
    url: baseUrl,
    browser,
    connectionType: 'cable',
  });
  if (result.success) {
    cleanupTestDirectory(result.testId);
  }

  expect(result.success).toBe(true);
  expect(start).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(1);
}, 60000);

test('does not touch network throttling without a connection type', async () => {
  await launchTest({ url: `${baseUrl}/drop`, browser });

  expect(start).not.toHaveBeenCalled();
  expect(stop).not.toHaveBeenCalled();
}, 60000);
