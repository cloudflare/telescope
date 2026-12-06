import { base } from '$app/paths';
import { env } from '$env/dynamic/private';
import { json } from '@sveltejs/kit';
import { localControllerEnabled, runLocationEnabled } from '../../../lib/server/local-controller.ts';
import { managedRunConfiguration, managedRunLocation, runLocationAccess } from '../../../lib/server/managed-runs.ts';
import { localBrowserInventory } from '../../../lib/server/browser-inventory.ts';

export const GET = () => {
  const ready = runLocationEnabled(env)
    && (managedRunLocation(env) ? Boolean(managedRunConfiguration(env)) : localControllerEnabled(env))
    && localBrowserInventory(env).browsers.length > 0;
  return json({
    profile: 'run-location', status: ready ? 'ready' : 'unavailable',
    ...(base ? { access: runLocationAccess(env) } : {}),
  }, { status: ready ? 200 : 503 });
};
