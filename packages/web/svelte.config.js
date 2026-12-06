import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

const locationBase = process.env.TELESCOPE_LOCAL_UI_BASE ?? '';
const slug = locationBase.slice('/cbt/locations/'.length);
if (locationBase && (locationBase !== `/cbt/locations/${slug}`
  || slug.length > 32 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) {
  throw new Error('TELESCOPE_LOCAL_UI_BASE must be /cbt/locations/<slug>');
}
const nodeAdapter = adapter({ out: 'build' });

export default {
  preprocess: vitePreprocess(),
  kit: {
    ...(locationBase ? { paths: { base: locationBase, relative: false } } : {}),
    adapter: locationBase ? {
      ...nodeAdapter,
      async adapt(builder) {
        await nodeAdapter.adapt(builder);
        // Protect adapter-served static files before the SvelteKit request hooks run.
        builder.copy(fileURLToPath(new URL('./src/lib/server/location-entrypoint.mjs', import.meta.url)), 'build/index.js');
        builder.copy(fileURLToPath(new URL('./src/lib/server/location-proxy.mjs', import.meta.url)), 'build/location-proxy.mjs');
        builder.rimraf('build/index.js.map');
      },
    } : nodeAdapter,
  },
};
