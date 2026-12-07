import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { launchTest } from '../src/index.js';
import { TestRunner } from '../src/testRunner.js';
import type { LaunchOptions } from '../src/types.js';

describe('Capture cleanup results', () => {
  let directory: string;
  let options: LaunchOptions;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'telescope-cleanup-'));
    options = {
      url: 'https://example.com/',
      browser: 'firefox',
      resultsDir: directory,
    };
    vi.spyOn(TestRunner.prototype, 'saveConfig').mockResolvedValue();
    vi.spyOn(TestRunner.prototype, 'writeResultManifest').mockResolvedValue();
    vi.spyOn(TestRunner.prototype, 'setupTest').mockResolvedValue();
    vi.spyOn(TestRunner.prototype, 'doNavigation').mockResolvedValue();
    vi.spyOn(TestRunner.prototype, 'postProcess').mockResolvedValue();
    vi.spyOn(TestRunner.prototype, 'finalizeFailure').mockResolvedValue();
    vi.spyOn(TestRunner.prototype, 'cleanup').mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('returns success after cleanup completes', async () => {
    expect(await launchTest(options)).toMatchObject({ success: true });
    expect(TestRunner.prototype.cleanup).toHaveBeenCalledOnce();
  });

  it('returns cleanup failure with the capture location after a successful run', async () => {
    vi.mocked(TestRunner.prototype.cleanup).mockRejectedValue(
      new Error('disk failure'),
    );
    expect(await launchTest(options)).toMatchObject({
      success: false,
      error: 'Capture cleanup failed: disk failure',
      testId: expect.any(String),
      resultsPath: expect.stringContaining(directory),
    });
    expect(TestRunner.prototype.writeResultManifest).toHaveBeenLastCalledWith(
      'failed',
      'Capture cleanup failed: disk failure',
    );
  });

  it('preserves the original execution error when cleanup also fails', async () => {
    vi.mocked(TestRunner.prototype.doNavigation).mockRejectedValue(
      new Error('navigation failed'),
    );
    vi.mocked(TestRunner.prototype.cleanup).mockRejectedValue(
      new Error('cleanup failed'),
    );
    expect(await launchTest(options)).toMatchObject({
      success: false,
      error: 'navigation failed',
      testId: expect.any(String),
    });
    expect(TestRunner.prototype.finalizeFailure).toHaveBeenCalledOnce();
    expect(TestRunner.prototype.cleanup).toHaveBeenCalledOnce();
  });
});
