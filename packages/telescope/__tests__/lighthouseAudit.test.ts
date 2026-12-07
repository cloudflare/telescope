import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  launch: vi.fn(),
  lighthouse: vi.fn(),
  close: vi.fn(),
  kill: vi.fn(),
  newPage: vi.fn(),
}));
vi.mock('node:fs', () => ({ existsSync: () => true }));
vi.mock('puppeteer-core', () => ({ launch: mocks.launch }));
vi.mock('lighthouse', () => ({ default: mocks.lighthouse }));

import { runLighthouseAudit } from '../src/lighthouseAudit.js';

let root: string;
const page = {};
const options = { url: 'https://example.com/', browser: 'chromium' as const };

beforeEach(async () => {
  vi.resetAllMocks();
  root = await mkdtemp(path.join(tmpdir(), 'cbt-audit-deadline-'));
  mocks.newPage.mockResolvedValue(page);
  mocks.close.mockResolvedValue(undefined);
  mocks.launch.mockResolvedValue({
    newPage: mocks.newPage,
    close: mocks.close,
    process: () => ({ kill: mocks.kill }),
  });
  mocks.lighthouse.mockResolvedValue({ lhr: { categories: {} } });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

it.skipIf(!process.getuid).each([0, 1000])(
  'applies Chromium sandbox flags only for root (uid %s)',
  async uid => {
    vi.spyOn(process, 'getuid').mockReturnValue(uid);
    await runLighthouseAudit(options, root);
    const args = mocks.launch.mock.calls[0][0].args as string[];
    expect(args.includes('--no-sandbox')).toBe(uid === 0);
    expect(args.includes('--disable-setuid-sandbox')).toBe(uid === 0);
    expect(
      JSON.parse(await readFile(path.join(root, 'lighthouse.json'), 'utf8'))
        .status,
    ).toBe('completed');
  },
);

it('passes a pipe-backed page to Lighthouse without a debugging port', async () => {
  await runLighthouseAudit(options, root);
  expect(mocks.launch.mock.calls[0][0]).toMatchObject({
    pipe: true,
    timeout: 10_000,
  });
  expect(mocks.launch.mock.calls[0][0]).not.toHaveProperty('debuggingPort');
  expect(mocks.lighthouse.mock.calls[0][1]).not.toHaveProperty('port');
  expect(mocks.lighthouse.mock.calls[0][3]).toBe(page);
  expect(mocks.close).toHaveBeenCalledOnce();
  expect(
    JSON.parse(await readFile(path.join(root, 'lighthouse.json'), 'utf8'))
      .status,
  ).toBe('completed');
});

it('bounds browser startup and records an unavailable audit', async () => {
  vi.useFakeTimers();
  mocks.launch.mockImplementation(
    ({ signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) =>
        signal.addEventListener(
          'abort',
          () => reject(new Error('Blocked startup')),
          { once: true },
        ),
      ),
  );
  const pending = runLighthouseAudit(options, root);
  await vi.advanceTimersByTimeAsync(120_000);
  await pending;
  expect(mocks.launch.mock.calls[0][0].signal.aborted).toBe(true);
  expect(mocks.lighthouse).not.toHaveBeenCalled();
  expect(
    JSON.parse(await readFile(path.join(root, 'lighthouse.json'), 'utf8'))
      .status,
  ).toBe('unavailable');
});

it('cancels during startup without waiting for the audit deadline', async () => {
  const controller = new AbortController();
  mocks.launch.mockImplementation(
    ({ signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) =>
        signal.addEventListener(
          'abort',
          () => reject(new Error('Cancelled startup')),
          { once: true },
        ),
      ),
  );
  const pending = runLighthouseAudit(
    { ...options, signal: controller.signal },
    root,
  );
  controller.abort();
  await pending;
  expect(
    JSON.parse(await readFile(path.join(root, 'lighthouse.json'), 'utf8'))
      .status,
  ).toBe('cancelled');
});

it('bounds audit execution and closes the browser', async () => {
  vi.useFakeTimers();
  mocks.lighthouse.mockImplementation(() => new Promise(() => {}));
  const pending = runLighthouseAudit(options, root);
  await vi.advanceTimersByTimeAsync(120_000);
  await pending;
  expect(mocks.close).toHaveBeenCalledOnce();
  expect(
    JSON.parse(await readFile(path.join(root, 'lighthouse.json'), 'utf8'))
      .status,
  ).toBe('unavailable');
});

it('kills the audit browser if graceful shutdown stalls', async () => {
  vi.useFakeTimers();
  mocks.close.mockImplementation(() => new Promise(() => {}));
  const pending = runLighthouseAudit(options, root);
  // Artifact persistence uses real file I/O before browser cleanup begins.
  await vi.waitFor(() => expect(mocks.close).toHaveBeenCalledOnce());
  await vi.advanceTimersByTimeAsync(5_000);
  await pending;
  expect(mocks.kill).toHaveBeenCalledWith('SIGKILL');
});
