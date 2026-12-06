import type { CDPSession, Page } from 'playwright';
import { networkTypes } from './connectivity.js';
import type { LaunchOptions } from './types.js';

const sessions = new WeakMap<Page, CDPSession>();

/** Managed profiles affect only this Chromium target; they never change host interfaces. */
export async function applyManagedNetwork(
  page: Page,
  options: LaunchOptions,
): Promise<void> {
  if (!options.managedContext || !options.connectionType) return;
  let session = sessions.get(page);
  if (!session) {
    session = await page.context().newCDPSession(page);
    sessions.set(page, session);
  }
  const profile = networkTypes[options.connectionType];
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: profile.rtt,
    downloadThroughput: (profile.down * 1000) / 8,
    uploadThroughput: (profile.up * 1000) / 8,
  });
}
