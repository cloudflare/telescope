import { once } from 'node:events';
import { Agent, createServer, request as httpRequest } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import { connect } from 'node:net';
import type { Socket } from 'node:net';

const LISTEN_HOST = '127.0.0.1';
const CONNECT_TIMEOUT = 30_000;
const HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

export function isAllowedBrowserURL(
  target: URL,
  allowedHosts: readonly string[],
): boolean {
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(target.protocol))
    return false;
  const hostname = target.hostname.toLowerCase().replace(/\.$/, '');
  return allowedHosts.some(entry => {
    const allowed = entry.toLowerCase().replace(/\.$/, '');
    if (!allowed.startsWith('*.')) return hostname === allowed;
    const suffix = allowed.slice(1);
    return hostname.endsWith(suffix) && hostname.length > suffix.length;
  });
}

function requestURL(value: string): URL | undefined {
  if (!/^http:\/\//i.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (!url.username && !url.password && !url.hash) return url;
  } catch {
    // Invalid proxy request targets are denied.
  }
  return undefined;
}

function tunnelURL(value: string): URL | undefined {
  // CONNECT uses authority form, including an explicit port for HTTPS.
  if (!/^(?:\[[a-f\d:.]+\]|[a-z\d._-]+):\d{1,5}$/i.test(value))
    return undefined;
  try {
    return new URL(`https://${value}`);
  } catch {
    return undefined;
  }
}

function endToEndHeaders(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  const forwarded = { ...headers };
  const nominated = (headers.connection ?? '').toLowerCase().split(',');
  for (const header of [...HOP_HEADERS, ...nominated]) {
    delete forwarded[header.trim()];
  }
  return forwarded;
}

export interface AgentBrowserProxy {
  server: string;
  close(): Promise<void>;
}

/** Checks each HTTP request and each HTTPS or WebSocket tunnel before dialing. */
export async function startAgentBrowserProxy(
  allowedHosts: readonly string[],
): Promise<AgentBrowserProxy> {
  const agent = new Agent({ keepAlive: true });
  const sockets = new Set<Socket>();
  let port: number;
  function track(socket: Socket): void {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  }
  function permitted(target: URL | undefined): target is URL {
    return (
      !!target &&
      target.port !== '0' &&
      isAllowedBrowserURL(target, allowedHosts) &&
      Number(target.port) !== port
    );
  }

  const server = createServer((request, response) => {
    const target = requestURL(request.url ?? '');
    if (!permitted(target)) {
      response.writeHead(403).end();
      return;
    }

    const headers = endToEndHeaders(request.headers);
    headers.host = target.host;
    const upstream = httpRequest(target, {
      agent,
      method: request.method,
      headers,
    });
    upstream.once('response', remote => {
      response.writeHead(
        remote.statusCode ?? 502,
        endToEndHeaders(remote.headers),
      );
      remote.on('error', () => response.destroy());
      remote.pipe(response);
    });
    upstream.setTimeout(CONNECT_TIMEOUT, () => upstream.destroy());
    upstream.once('error', () => {
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    });
    response.once('close', () => {
      if (!response.writableFinished) upstream.destroy();
    });
    request.pipe(upstream);
  });

  server.on('connection', track);
  server.on('upgrade', (_request, socket) => socket.destroy());
  server.on('connect', (request, socket, head) => {
    socket.on('error', () => socket.destroy());
    const target = tunnelURL(request.url ?? '');
    if (!permitted(target)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }

    const upstream = connect({
      host: target.hostname.replace(/^\[|\]$/g, ''),
      port: Number(target.port || 443),
    });
    track(upstream);
    const deadline = setTimeout(
      () => upstream.destroy(new Error('Connect timeout')),
      CONNECT_TIMEOUT,
    );
    let established = false;
    upstream.once('connect', () => {
      clearTimeout(deadline);
      established = true;
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(socket).pipe(upstream);
    });
    upstream.once('error', () => {
      if (established) socket.destroy();
      else socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
    });
    upstream.once('close', () => clearTimeout(deadline));
    socket.once('close', () => upstream.destroy());
  });

  server.listen(0, LISTEN_HOST);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Could not start the agent browser proxy');
  }
  port = address.port;

  return {
    server: `http://${LISTEN_HOST}:${port}`,
    async close() {
      const closed = new Promise<void>((resolve, reject) => {
        server.close(error => (error ? reject(error) : resolve()));
      });
      agent.destroy();
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}
