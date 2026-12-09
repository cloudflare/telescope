import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEVELOPMENT_SESSION, DEVELOPMENT_SUBMISSION_ERROR } from './dev-fixtures.mjs';

const dashboard = process.env.CBT_DEV_SERVER === 'dashboard';
const root = process.cwd();
const require = createRequire(resolve(root, 'package.json'));
const { createServer } = await import(pathToFileURL(require.resolve('vite')).href);
const port = Number(process.env.CBT_DEV_PORT);
const base = '/cbt/locations/local';

const server = await createServer({
  root,
  configFile: resolve(root, dashboard ? 'vite.app.config.ts' : 'vite.config.ts'),
  clearScreen: false,
  plugins: [{
    name: 'cbt-local-development',
    configureServer(vite) {
      vite.middlewares.use((request, response, next) => {
        const path = new URL(request.url, 'http://localhost').pathname;
        if (dashboard && path === '/__cbt_dev') {
          response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          response.end(JSON.stringify({ product: 'corridora-cbt-development', web: process.env.CBT_DEV_WEB_ROOT }));
          return;
        }
        if (!dashboard && request.method === 'POST' && [base + '/managed-api/runs', base + '/managed-api/batches'].includes(path)) {
          request.resume();
          response.writeHead(501, { 'content-type': 'application/json', 'cache-control': 'no-store' });
          response.end(JSON.stringify({ error: DEVELOPMENT_SUBMISSION_ERROR }));
          return;
        }
        if (dashboard && (path === '/' || path === '/cbt/run')) {
          response.writeHead(307, { location: path === '/' ? '/cbt' : `${base}/run` });
          response.end();
          return;
        }
        // Only these loopback dev processes receive a fixture identity. Production
        // hooks still authenticate it through the isolated local API normally.
        if (path.startsWith('/cbt') || path.startsWith('/api/cbt/')) {
          const cookies = (request.headers.cookie ?? '').split(';').filter(cookie => !cookie.trim().startsWith('corridora_session='));
          cookies.push(`corridora_session=${DEVELOPMENT_SESSION}${path === '/cbt/demo' ? '-demo' : ''}`);
          request.headers.cookie = cookies.filter(Boolean).join('; ');
        }
        next();
      });
    },
  }],
  server: {
    host: '127.0.0.1', port, strictPort: true, open: dashboard && process.env.CBT_DEV_OPEN === 'true' ? '/cbt' : false,
    ...(dashboard ? { proxy: {
      [base]: {
        target: process.env.CBT_DEV_RUN_ORIGIN, changeOrigin: false, ws: true,
        headers: { 'x-corridora-telescope-proxy-token': process.env.TELESCOPE_LOCATION_PROXY_TOKEN },
      },
    } } : {}),
  },
});
try { await server.listen(); }
catch (error) {
  console.error(error.message);
  await server.close();
  process.exit(1);
}
process.send?.({ type: 'ready' });
process.on('message', async message => {
  if (message === 'close') { await server.close(); process.exit(0); }
});
