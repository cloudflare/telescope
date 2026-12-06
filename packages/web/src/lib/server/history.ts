const ID = '[A-Za-z0-9][A-Za-z0-9_-]{0,159}';
const artifactRoute = new RegExp(`^tests/${ID}/artifacts/(?:[A-Za-z0-9_@.-]+/)*[A-Za-z0-9_@.-]+$`);
const resultRoute = new RegExp(`^tests/${ID}(?:/download)?$`);
const privateHeaders = { 'cache-control': 'private, no-store', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff' };
const failure = (status: number, message: string) => new Response(JSON.stringify({ message }), {
  status, headers: { ...privateHeaders, 'content-type': 'application/json' },
});

/** Fixed owner-authorized library paths; anonymous browser data never enters this API without an explicit import. */
export async function proxyHistory(request: Request, path: string, base: string, userId: string | null,
  demo = false, perform: typeof fetch = fetch): Promise<Response> {
  if (!userId) return failure(401, 'Sign in to access your account test history.');
  const importing = request.method === 'POST' && path === 'tests/import';
  if (!['GET', 'HEAD'].includes(request.method) && !importing) return failure(405, 'This library operation is unavailable.');
  if (/[\\%\u0000-\u0020\u007f]/.test(path) || path.split('/').some(part => part.startsWith('.'))
    || (path !== 'tests' && !resultRoute.test(path) && !artifactRoute.test(path))) return failure(404, 'Telescope resource not found.');
  const source = new URL(request.url);
  const keys = path === 'tests' ? ['limit', 'offset'] : [];
  if ([...source.searchParams.keys()].some(key => !keys.includes(key) || source.searchParams.getAll(key).length !== 1)) return failure(400, 'Unsupported library query.');
  const cookie = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith('corridora_session='));
  if (!cookie) return failure(401, 'Sign in to access your account test history.');
  const target = new URL(`/web/api/v1/cbt/${path}`, base);
  target.search = source.search;
  const binary = artifactRoute.test(path) || path.endsWith('/download');
  const headers = new Headers({ accept: binary ? '*/*' : 'application/json', cookie, origin: importing ? target.origin : source.origin,
    'x-forwarded-host': source.host });
  let body: Uint8Array | undefined;
  if (importing) {
    if (demo) return failure(403, 'Demo accounts cannot sync test history.');
    if (request.headers.get('origin') !== source.origin) return failure(403, 'A same-origin history import is required.');
    if (request.headers.get('x-telescope-history-user') !== userId) return failure(409, 'Your signed-in account changed. Reload before syncing previous runs.');
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) return failure(415, 'History import requires JSON.');
    const chunks: Uint8Array[] = []; let size = 0;
    const reader = request.body?.getReader();
    if (reader) while (true) {
      const next = await reader.read(); if (next.done) break;
      size += next.value.byteLength;
      if (size > 4 * 1024 * 1024) { await reader.cancel(); return failure(413, 'The selected history is too large to import in one request.'); }
      chunks.push(next.value);
    }
    body = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    headers.set('content-type', 'application/json');
  }
  const range = request.headers.get('range');
  if (range && binary) {
    if (!/^bytes=\d+-\d*$/.test(range)) return failure(416, 'Unsupported artifact range.');
    headers.set('range', range);
  }
  try {
    const upstream = await perform(target, { method: importing ? 'POST' : 'GET', headers,
      ...(body ? { body: body as BodyInit } : {}), credentials: 'omit', redirect: 'manual',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(importing ? 120_000 : 60_000)]) });
    if (upstream.status >= 300 && upstream.status < 400) return failure(502, 'The result library returned an unexpected redirect.');
    if (!binary && !upstream.headers.get('content-type')?.includes('application/json')) return failure(502, 'The result library returned invalid data.');
    const output = new Headers(privateHeaders);
    for (const key of ['content-type', 'content-length', 'content-disposition', 'content-range', 'accept-ranges', 'retry-after']) {
      const value = upstream.headers.get(key); if (value) output.set(key, value);
    }
    if (binary) output.set('content-security-policy', "default-src 'none'; sandbox");
    if (request.method === 'HEAD') { await upstream.body?.cancel(); return new Response(null, { status: upstream.status, headers: output }); }
    return new Response(upstream.body, { status: upstream.status, headers: output });
  } catch { return failure(503, 'The account result library is unavailable. Previous runs remain in this browser.'); }
}
