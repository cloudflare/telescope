import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'TELESCOPE_');
  return {
    plugins: [sveltekit()],
    resolve: { dedupe: ['svelte', '@sveltejs/kit', '@corridora/waterfall'] },
    server: {
      host: '127.0.0.1',
      proxy: env.TELESCOPE_API_URL ? { '/api': { target: env.TELESCOPE_API_URL, changeOrigin: true } } : undefined,
    },
  };
});
