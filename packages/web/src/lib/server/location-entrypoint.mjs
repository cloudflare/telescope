import { createServer, ServerResponse } from 'node:http';
import { handler } from './handler.js';
import { isLocationProxyToken, isTrustedLocationProxy, LOCATION_PROXY_TOKEN_HEADER } from './location-proxy.mjs';

const token = process.env.TELESCOPE_LOCATION_PROXY_TOKEN;
if (!isLocationProxyToken(token)) throw new Error('A mounted Telescope location requires TELESCOPE_LOCATION_PROXY_TOKEN');

class LocationResponse extends ServerResponse {
  writeHead(...args) {
    this.setHeader('cache-control', 'private, no-store');
    return super.writeHead(...args);
  }
}

const server = createServer({ ServerResponse: LocationResponse }, (request, response) => {
  if (!isTrustedLocationProxy(request.headers[LOCATION_PROXY_TOKEN_HEADER], token)) {
    response.writeHead(404).end();
    return;
  }
  handler(request, response);
});

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || '3000');
server.listen(port, host, () => console.log(`Listening on ${host}:${server.address().port}`));

function shutdown() {
  server.close();
  setTimeout(() => server.closeAllConnections(), 30_000).unref();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
