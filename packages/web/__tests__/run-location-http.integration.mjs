import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const jobId = "8e017a09-8da4-40ae-8442-65299d0b8430";
const organizationId = "76442fc9-c226-497c-903b-21b6cd98a843";
const localToken = "fixture-only-controller-token";
const centralUrl = "https://app.corridora.ai/cbt/results";
const centralOrigin = "https://app.corridora.ai";
const locationOrigin = "https://telescope-fixture.example.test";
const locationSelectUrl = "https://app.corridora.ai/cbt/locations";
const mountedBase = "/cbt/locations/fixture-region";
const proxyToken = "fixture-only-private-telescope-proxy-token";
const redirectTraceId = "b123456789abcdef0123456789abcdef";
const browserInventory = "chromium,chrome,chrome-beta,canary,edge,firefox,safari";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function chooseEssentialOnly(page) {
  const heading = page.getByRole("heading", { name: "Privacy preferences", exact: true });
  await heading.waitFor();
  await page.getByRole("button", { name: "Essential only", exact: true }).click();
  await heading.waitFor({ state: "hidden" });
  assert.equal(
    await page.getByRole("button", { name: "Privacy preferences", exact: true }).count(),
    0,
  );
}

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require("playwright");
} catch {
  try {
    playwright = require(
      join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "playwright"),
    );
  } catch {
    /* Optional browser dependency. */
  }
}

test("run location serves only operator runs and keeps saved capture access local", {
  timeout: 40_000,
}, async (t) => {
  const code = randomBytes(32).toString("base64url");
  const sessionId = `8e017a09-8da4-40ae-8442-65299d0b8431.${randomBytes(32).toString("base64url")}`;
  const exchanges = [];
  const api = createServer(async (request, response) => {
    response.setHeader("content-type", "application/json");
    if (request.url === "/web/api/v1/auth/cbt/exchange") {
      assert.equal(request.method, "POST");
      assert.equal(request.headers.origin, locationOrigin);
      assert.equal(request.headers.cookie, undefined);
      let body = "";
      for await (const chunk of request) body += chunk;
      const exchange = JSON.parse(body);
      exchanges.push(exchange);
      if (exchange.code !== code || exchanges.length !== 1) {
        response.writeHead(400).end("{}");
        return;
      }
      response.setHeader(
        "set-cookie",
        `corridora_session=${sessionId}; Path=/; Max-Age=3600; HttpOnly; SameSite=Lax; Secure; Domain=.example.test`,
      );
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    assert.equal(request.url, "/web/api/v1/auth/me");
    const cookie = request.headers.cookie;
    response.end(
      JSON.stringify({
        user: {
          id: "fixture-user",
          username: "Fixture",
          is_system_admin: cookie !== "corridora_session=member",
        },
        demo_mode: cookie === "corridora_session=demo",
      }),
    );
  });
  const apiPort = await listen(api);
  t.after(() => new Promise((resolve) => api.close(resolve)));

  const exported = [];
  const ingest = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    exported.push({ path: request.url, headers: request.headers, payload: JSON.parse(body) });
    if (request.url === "/v1/traces" && body.includes(redirectTraceId)) {
      response.writeHead(307, { location: "/unexpected-redirect-target" }).end();
      return;
    }
    response.writeHead(200, { "content-type": "application/json" }).end("{}");
  });
  const ingestPort = await listen(ingest);
  t.after(() => new Promise((resolve) => ingest.close(resolve)));

  const calls = [];
  const job = {
    id: jobId,
    options: { url: "https://www.example.test/", browser: "firefox", timeout: 30_000 },
    status: "passed",
  };
  const controller = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    calls.push({
      path: request.url,
      method: request.method,
      body,
      authorization: request.headers.authorization,
      traceparent: request.headers.traceparent,
    });
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ job }));
  });
  const controllerPort = await listen(controller);
  t.after(() => new Promise((resolve) => controller.close(resolve)));

  const reservation = createServer();
  const uiPort = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const origin = `http://127.0.0.1:${uiPort}`;
  const ui = spawn(process.execPath, ["build/index.js"], {
    cwd: process.env.TELESCOPE_TEST_RUNTIME_DIR || new URL("../", import.meta.url),
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(uiPort),
      ORIGIN: locationOrigin,
      NODE_ENV: "production",
      CORRIDORA_API_URL: `http://127.0.0.1:${apiPort}`,
      TELESCOPE_LOCAL_PROFILE: "run-location",
      TELESCOPE_LOCAL_CENTRAL_URL: "https://app.corridora.ai/rum/cbt",
      CORRIDORA_DASHBOARD_URL: centralOrigin,
      TELESCOPE_LOCAL_CONTROLLER_URL: `http://127.0.0.1:${controllerPort}`,
      TELESCOPE_LOCAL_TOKEN: localToken,
      TELESCOPE_LOCAL_BROWSER: "chromium",
      TELESCOPE_LOCAL_BROWSERS: browserInventory,
      OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${ingestPort}`,
      OTEL_SERVER_KEY: "fixture-ingest-key",
      OTEL_SERVICE_NAME: "",
      OTEL_RESOURCE_ATTRIBUTES: "",
      OTEL_SERVICE_ROLE: "",
      CORRIDORA_OTEL_SINK: "0",
      OTEL_TRACING_ENABLED: "1",
      OTEL_CLIENT_TRACING_ENABLED: "1",
      TELESCOPE_CLIENT_TELEMETRY_ENABLED: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  for (const output of [ui.stdout, ui.stderr])
    output.on("data", (chunk) => {
      logs = (logs + chunk).slice(-16_000);
    });
  t.after(async () => {
    if (ui.exitCode === null) {
      ui.kill("SIGTERM");
      await once(ui, "exit");
    }
  });

  let health;
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      health = await fetch(origin + "/cbt/health");
      break;
    } catch {
      /* Wait for the UI. */
    }
    if (ui.exitCode !== null) break;
    await delay(100);
  }
  assert.equal(health?.status, 200, logs);
  assert.deepEqual(await health.json(), { profile: "run-location", status: "ready" });
  const visit = (path, identity, init = {}) =>
    fetch(origin + path, {
      ...init,
      redirect: "manual",
      headers: {
        ...(identity ? { cookie: "corridora_session=" + identity } : {}),
        ...init.headers,
      },
    });

  const home = await visit("/cbt");
  assert.equal(home.status, 303);
  assert.equal(home.headers.get("location"), "/cbt/run");
  const anonymous = await visit("/cbt/run");
  assert.equal(anonymous.status, 303);
  const login = new URL(anonymous.headers.get("location"));
  assert.equal(login.origin + login.pathname, `${centralOrigin}/login`);
  const continuation = new URL(login.searchParams.get("redirect"), centralOrigin);
  assert.equal(continuation.pathname, "/cbt/auth/continue");
  assert.equal(continuation.searchParams.get("origin"), locationOrigin);
  assert.equal(continuation.searchParams.get("returnTo"), "/cbt/run");
  const verifierCookie = anonymous.headers.get("set-cookie").split(";")[0];
  assert.match(verifierCookie, /^__Host-corridora_telescope_sign_in=[A-Za-z0-9_-]{43}$/);
  assert.doesNotMatch(anonymous.headers.get("set-cookie"), /Domain=/i);
  const verifier = verifierCookie.split("=")[1];
  assert.equal(
    continuation.searchParams.get("challenge"),
    createHash("sha256").update(verifier).digest("base64url"),
  );
  assert.ok(!login.href.includes(verifier));

  const progress = `/cbt/runs/${jobId}?otel=0`;
  const legacy = await visit(`/cbt/login?redirect=${encodeURIComponent(progress)}`, undefined, {
    headers: { cookie: verifierCookie },
  });
  assert.equal(legacy.status, 303);
  const legacyLogin = new URL(legacy.headers.get("location"));
  assert.equal(legacyLogin.origin + legacyLogin.pathname, `${centralOrigin}/login`);
  assert.equal(
    new URL(legacyLogin.searchParams.get("redirect"), centralOrigin).searchParams.get("returnTo"),
    progress,
  );
  const unsafe = await visit("/login?redirect=https%3A%2F%2Felsewhere.example.test");
  const unsafeLogin = new URL(unsafe.headers.get("location"));
  assert.equal(
    new URL(unsafeLogin.searchParams.get("redirect"), centralOrigin).searchParams.get("returnTo"),
    "/cbt/run",
  );
  assert.equal(
    (
      await visit("/cbt/auth-api/login", undefined, {
        method: "POST",
        headers: { "content-type": "application/json", origin: locationOrigin },
        body: "{}",
      })
    ).status,
    404,
  );

  const callback = `/cbt/auth/callback?code=${code}&returnTo=${encodeURIComponent(progress)}`;
  assert.equal((await visit(callback)).status, 400);
  assert.equal(
    (await visit(callback, undefined, { method: "HEAD", headers: { cookie: verifierCookie } }))
      .status,
    405,
  );
  assert.equal(
    (
      await visit(
        `/cbt/auth/callback?code=${code}&returnTo=%2F%2Felsewhere.example.test`,
        undefined,
        {
          headers: { cookie: verifierCookie },
        },
      )
    ).status,
    400,
  );
  assert.deepEqual(exchanges, []);
  const signedIn = await visit(callback, undefined, { headers: { cookie: verifierCookie } });
  assert.equal(signedIn.status, 303, logs);
  assert.equal(signedIn.headers.get("location"), progress);
  assert.equal(signedIn.headers.get("referrer-policy"), "no-referrer");
  assert.equal(signedIn.headers.get("cache-control"), "private, no-store");
  const session = signedIn.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith("corridora_session="));
  assert.ok(session?.startsWith(`corridora_session=${sessionId};`));
  assert.match(session, /; HttpOnly; Secure; SameSite=Lax/i);
  assert.doesNotMatch(session, /Domain=/i);
  assert.ok(
    signedIn.headers
      .getSetCookie()
      .some((cookie) => cookie.startsWith("__Host-corridora_telescope_sign_in=;")),
  );
  assert.deepEqual(exchanges, [{ origin: locationOrigin, code, verifier }]);
  assert.equal(
    (await visit(callback, undefined, { headers: { cookie: verifierCookie } })).status,
    400,
  );
  assert.equal((await visit("/cbt/run", sessionId)).status, 200);
  const results = await visit("/cbt/results");
  assert.equal(results.status, 303);
  assert.equal(results.headers.get("location"), centralUrl);
  assert.equal((await visit("/preview/cbt/result", "admin")).status, 404);
  assert.equal(
    (await visit("/cbt/library-api/tests/import", "admin", { method: "POST" })).status,
    404,
  );

  const queue = "/cbt/local-api/jobs";
  const request = (options, additional = {}) => ({
    method: "POST",
    headers: { "content-type": "application/json", origin: locationOrigin },
    body: JSON.stringify({ options }),
    ...additional,
  });
  assert.equal((await visit(queue, undefined, request(job.options))).status, 401);
  for (const identity of ["member", "demo"]) {
    assert.equal((await visit(queue, identity, request(job.options))).status, 403);
    assert.equal((await visit("/cbt/run", identity)).status, 403);
  }
  assert.equal((await visit(queue, "admin")).status, 404);
  assert.equal((await visit("/cbt/local-api/results", "admin")).status, 404);
  const runPage = await visit("/cbt/run", "admin");
  assert.equal(runPage.status, 200);
  const html = await runPage.text();
  assert.match(html, /Run a test on this server/);
  assert.match(html, /Safari \(WebKit\)/);
  assert.ok(html.includes(centralUrl));
  assert.ok(html.includes('href="' + locationSelectUrl + '"'));
  assert.doesNotMatch(
    html,
    /Runs on this server|Design preview|captures stay on this server|saved captures remain on this server|Uploading to Corridora/,
  );

  assert.equal(
    (
      await visit(
        queue,
        "admin",
        request({ ...job.options, uploadUrl: "https://elsewhere.example.test/" }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await visit(queue, "admin", request({ ...job.options, args: ["fixture-flag"] }))).status,
    400,
  );
  assert.equal(
    (await visit(queue, "admin", request({ ...job.options, browser: "opera" }))).status,
    400,
  );
  assert.equal(
    (await visit(queue, "admin", request({ ...job.options, url: "file:///private/capture.zip" })))
      .status,
    400,
  );
  assert.equal(
    (
      await visit(
        queue,
        "admin",
        request(job.options, {
          headers: {
            "content-type": "application/json",
            origin: "https://elsewhere.example.test/",
          },
        }),
      )
    ).status,
    403,
  );
  assert.deepEqual(calls, []);

  const traceId = "a123456789abcdef0123456789abcdef";
  const parentSpanId = "1234567890abcdef";
  const runRequest = request(job.options);
  runRequest.headers.traceparent = `00-${traceId}-${parentSpanId}-01`;
  assert.deepEqual(await (await visit(queue, "admin", runRequest)).json(), { job });
  assert.deepEqual(
    await (
      await visit(queue + "/" + jobId, "admin", {
        headers: { traceparent: runRequest.headers.traceparent },
      })
    ).json(),
    { job },
  );
  assert.deepEqual(
    calls.map((call) => [call.method, call.path]),
    [
      ["POST", "/api/local/jobs"],
      ["GET", "/api/local/jobs/" + jobId],
    ],
  );
  assert.deepEqual(JSON.parse(calls[0].body), { options: job.options });
  assert.ok(calls.every((call) => call.authorization === "Bearer " + localToken));

  const spans = () =>
    exported.flatMap((item) =>
      item.payload.resourceSpans.flatMap((resource) =>
        resource.scopeSpans.flatMap((scope) =>
          scope.spans
            .filter((span) => span.traceId === traceId)
            .map((span) => ({ item, resource: resource.resource.attributes, span })),
        ),
      ),
    );
  for (let attempt = 0; spans().length < 4 && attempt < 100; attempt++) await delay(30);
  assert.equal(spans().length, 4);
  const server = spans().find((raw) => raw.span.kind === 2 && raw.span.name.startsWith("POST "));
  const client = spans().find((raw) => raw.span.kind === 3 && raw.span.name.endsWith("job.submit"));
  assert.ok(server, "SvelteKit SERVER span");
  assert.ok(client, "Local controller CLIENT span");
  assert.equal(server.span.name, "POST /cbt/local-api/[...path]");
  assert.equal(server.span.parentSpanId, parentSpanId);
  assert.equal(client.span.name, "telescope.controller.job.submit");
  assert.equal(client.span.parentSpanId, server.span.spanId);
  assert.equal(calls[0].traceparent, `00-${traceId}-${client.span.spanId}-01`);
  for (const { item, resource } of spans()) {
    assert.equal(item.path, "/v1/traces");
    assert.equal(item.headers["x-corridora-key"], "fixture-ingest-key");
    assert.equal(item.headers["x-corridora-ingest-source"], "service_trace");
    assert.ok(
      resource.some(
        (attribute) =>
          attribute.key === "service.name" &&
          attribute.value.stringValue === "corridora-telescope-server",
      ),
    );
    const payload = JSON.stringify(item.payload);
    for (const privateValue of [
      localToken,
      jobId,
      job.options.url,
      "fixture-user",
      "fixture-ingest-key",
    ]) {
      assert.ok(!payload.includes(privateValue), "private request values stay outside OTLP spans");
    }
  }

  const timing = {
    route: "run",
    navigation: "document",
    startedAtUnixMs: Date.now() - 25,
    durationMs: 25,
  };
  const relay = (identity, payload = timing, source = locationOrigin, consent = "granted") =>
    visit("/cbt/telemetry/client", identity, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: source,
        ...(consent === null ? {} : { "x-corridora-analytics-consent": consent }),
      },
      body: JSON.stringify(payload),
    });
  assert.equal((await relay(undefined)).status, 401);
  for (const identity of ["member", "demo"]) assert.equal((await relay(identity)).status, 403);
  assert.equal((await relay("admin", timing, "https://elsewhere.example.test")).status, 403);
  assert.equal((await relay("admin", timing, locationOrigin, null)).status, 403);
  assert.equal((await relay("admin", timing, locationOrigin, "denied")).status, 403);
  assert.equal((await relay("admin", { ...timing, testUrl: job.options.url })).status, 400);
  assert.equal((await relay("admin")).status, 204);
  const browser = exported.filter((item) =>
    item.payload.resourceSpans[0].resource.attributes.some(
      (attribute) =>
        attribute.key === "service.name" &&
        attribute.value.stringValue === "corridora-telescope-client",
    ),
  );
  assert.equal(browser.length, 1);
  assert.equal(browser[0].path, "/v1/traces");
  assert.equal(browser[0].headers["x-corridora-key"], "fixture-ingest-key");
  assert.equal(
    browser[0].payload.resourceSpans[0].scopeSpans[0].spans[0].name,
    "telescope document run",
  );

  assert.equal(
    (
      await visit(queue + "/" + jobId, "admin", {
        headers: { traceparent: `00-${redirectTraceId}-${parentSpanId}-01` },
      })
    ).status,
    200,
  );
  const redirectExports = () =>
    exported.filter((item) => JSON.stringify(item.payload).includes(redirectTraceId));
  for (let attempt = 0; redirectExports().length < 2 && attempt < 100; attempt++) await delay(30);
  await delay(100);
  assert.equal(redirectExports().length, 2);
  assert.ok(
    exported.every((item) => item.path === "/v1/traces"),
    "span exports must never follow a collector redirect",
  );
  assert.ok(
    exported.every((item) => !JSON.stringify(item.payload).includes("/cbt/telemetry/client")),
    "relay requests must not generate SSR spans",
  );
});

test("bulk testing retains its draft, charges each URL, and reads the selected workspace allowance", {
  timeout: 35_000,
  skip: !playwright,
}, async (t) => {
  const origin = await startManagedUI(t);
  const browser = await playwright.chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.addCookies([{ name: "corridora_session", value: "admin", url: origin }]);
  const page = await context.newPage();
  const run = {
    id: jobId,
    status: "scheduled",
    url: "https://example.com/",
    browser: "chromium",
    name: "Bulk fixture",
  };
  let allowanceUnavailable = true;
  await page.route(`${origin}/cbt/managed-api/quota`, (route) => {
    if (allowanceUnavailable) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    return route.continue();
  });
  let submitted;
  await page.route(`${origin}/cbt/managed-api/batches`, async (route) => {
    submitted = route.request().postDataJSON();
    assert.equal(route.request().headers()["x-corridora-tenant-id"], organizationId);
    await route.fulfill({ status: 202, json: { run } });
  });
  await page.route(`${origin}/cbt/managed-api/batches/${jobId}`, (route) =>
    route.fulfill({ json: { run } }),
  );
  await page.goto(origin + "/cbt/run");
  await chooseEssentialOnly(page);
  const balance = page.getByRole("status", { name: "Tests remaining" });
  await balance
    .getByText("Could not refresh your run allowance. Limits are checked when you submit.", {
      exact: true,
    })
    .waitFor();
  assert.deepEqual(await balance.locator("dd").allTextContents(), ["—", "—"]);
  allowanceUnavailable = false;
  await balance.getByRole("button", { name: "Refresh allowance", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Tests remaining"] dd')?.textContent === "93",
  );
  await page.getByRole("combobox", { name: "Workspace", exact: true }).click();
  await page.getByRole("option", { name: "Storefront team", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Tests remaining"] dd')?.textContent === "493",
  );
  assert.deepEqual(await balance.locator("dd").allTextContents(), ["493", "4,935"]);
  await page.getByRole("textbox", { name: "URL", exact: true }).fill(run.url);
  await page.getByRole("checkbox", { name: "Repeat view", exact: true }).check();
  await page.getByRole("checkbox", { name: "Run Lighthouse audit", exact: true }).check();
  await page.getByText("Advanced settings", { exact: true }).click();
  await page.getByRole("tab", { name: "Bulk testing", exact: true }).click();
  const urls = page.getByRole("textbox", { name: "Additional URLs for bulk testing", exact: true });
  await urls.fill("https://example.com/second");
  const charge = page.getByRole("region", { name: "Run charge" });
  assert.deepEqual(await charge.locator("dd").allTextContents(), ["2", "2", "0", "2", "6"]);
  await page.getByRole("tab", { name: "# runs", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Number of runs" }).fill("2");
  assert.deepEqual(await charge.locator("dd").allTextContents(), ["4", "4", "0", "2", "10"]);
  await page.getByRole("tab", { name: "Bulk testing", exact: true }).click();
  assert.equal(await urls.inputValue(), "https://example.com/second");
  await urls.fill(
    Array.from({ length: 10 }, (_, index) => `https://example.com/${index}`).join("\n"),
  );
  assert.ok(await page.getByRole("button", { name: "Run test", exact: true }).isDisabled());
  await urls.fill("https://example.com/second");
  await page.getByRole("button", { name: "Run test", exact: true }).click();
  await page.waitForURL(
    (url) => url.pathname === `/cbt/runs/${jobId}` && url.searchParams.get("batch") === "1",
  );
  assert.deepEqual(
    submitted.tests.map((test) => test.url),
    ["https://example.com/", "https://example.com/second"],
  );
  assert.ok(
    submitted.tests.every(
      (test) =>
        test.runCount === 2 &&
        test.repeatView === true &&
        test.lighthouse === true &&
        test.publicResult === false,
    ),
  );
});

async function startManagedUI(t, siteKey, operatorOnly = false, locationBase = "") {
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const sessionFixture = `
    const realFetch = globalThis.fetch;
    globalThis.fetch = (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const runsPath = '/web/api/v1/cbt/runs';
      if (url.href === 'https://api.example.test/web/api/v1/cbt/quota') {
        const request = new Request(input, options);
        const cookie = request.headers.get('cookie');
        if (!['corridora_session=admin', 'corridora_session=member'].includes(cookie)) return Promise.resolve(Response.json({}, { status: 401 }));
        const workspace = request.headers.get('x-corridora-tenant-id');
        if (workspace && workspace !== '${organizationId}') return Promise.resolve(Response.json({}, { status: 403 }));
        return Promise.resolve(Response.json({ quota: {
          daily: { limit: workspace ? '500' : '100', used: 7, resetsAt: '2026-12-04T00:00:00Z' },
          monthly: { limit: workspace ? '5000' : '1000', used: 65, resetsAt: '2027-01-01T00:00:00Z' },
        } }));
      }
      if (url.origin === 'https://api.example.test'
        && [runsPath, runsPath + '/${jobId}', runsPath + '/${jobId}/cancel'].includes(url.pathname)) {
        const request = new Request(input, options);
        const headers = request.headers;
        const cookie = headers.get('cookie');
        if (!cookie || headers.has('x-telescope-client-ip')) throw new Error('The location must relay runs with a session and without the browser address.');
        if (cookie === 'corridora_session=demo') return Promise.resolve(Response.json({}, { status: 403 }));
        if (!['corridora_session=member', 'corridora_session=admin'].includes(cookie)) return Promise.resolve(Response.json({}, { status: 401 }));
        const workspace = headers.get('x-corridora-tenant-id');
        if (workspace && workspace !== '${organizationId}') return Promise.resolve(Response.json({}, { status: 403 }));
        const submitting = url.pathname === runsPath && request.method === 'POST';
        return Promise.resolve(Response.json({
          run: { id: '${jobId}', url: 'https://example.com/', browser: 'chromium', timeout: 30_000,
            status: url.pathname.endsWith('/cancel') ? 'cancelled' : 'scheduled',
            name: workspace ? 'Organization run' : null, createdAt: '2026-11-29T20:00:00.000Z' },
        }, { status: submitting ? 202 : 200 }));
      }
      if (url.href !== 'https://api.example.test/web/api/v1/auth/me') return realFetch(input, options);
      const cookie = new Request(input, options).headers.get('cookie');
      const identity = cookie?.replace(/^corridora_session=/, '');
      if (!['admin', 'member', 'demo'].includes(identity)) return Promise.resolve(Response.json({}, { status: 401 }));
      return Promise.resolve(Response.json({
        user: { id: 'fixture-user', username: 'Fixture', is_system_admin: identity !== 'member' },
        demo_mode: identity === 'demo',
        tenants: [{ id: '${organizationId}', slug: 'storefront', name: 'Storefront team', role: identity === 'member' ? 'member' : 'system_admin',
          member_role: identity === 'admin' ? 'tenant_admin' : 'member', is_member: true, is_active: true }],
      }));
    };
  `;
  const ui = spawn(
    process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(sessionFixture)}`, "build/index.js"],
    {
      cwd: process.env.TELESCOPE_TEST_RUNTIME_DIR || new URL("../", import.meta.url),
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(port),
        ORIGIN: origin,
        NODE_ENV: "production",
        OTEL_TRACING_ENABLED: "0",
        CORRIDORA_API_URL: "https://api.example.test",
        CORRIDORA_DASHBOARD_URL: centralOrigin,
        TELESCOPE_LOCAL_PROFILE: "run-location",
        TELESCOPE_LOCAL_MANAGED_RUNS: "true",
        TELESCOPE_LOCAL_UI_BASE: locationBase,
        TELESCOPE_LOCATION_PROXY_TOKEN: locationBase ? proxyToken : "",
        TELESCOPE_MANAGED_OPERATOR_ONLY: String(operatorOnly),
        TELESCOPE_LOCAL_BROWSER: "chromium",
        TELESCOPE_LOCAL_BROWSERS: browserInventory,
        TELESCOPE_MANAGED_RELAY_TOKEN: "fixture-only-managed-run-relay-token",
        TELESCOPE_TURNSTILE_SITE_KEY: siteKey,
        CORRIDORA_TURNSTILE_SITE_KEY: "signup-fixture-site-key",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let logs = "";
  for (const output of [ui.stdout, ui.stderr])
    output.on("data", (chunk) => {
      logs = (logs + chunk).slice(-16_000);
    });
  t.after(async () => {
    if (ui.exitCode === null) {
      ui.kill("SIGTERM");
      await once(ui, "exit");
    }
  });
  for (let attempt = 0; attempt < 100 && ui.exitCode === null; attempt++) {
    const health = locationBase ? `${locationBase}/health` : "/cbt/health";
    const headers = locationBase ? { "x-corridora-telescope-proxy-token": proxyToken } : {};
    try {
      if ((await fetch(origin + health, { headers })).ok) return origin;
    } catch {
      /* Wait for the UI. */
    }
    await delay(100);
  }
  assert.fail(logs || "Managed run location did not start.");
}

test("standalone managed runs require a Corridora account even with a stale guest key", {
  timeout: 20_000,
}, async (t) => {
  const origin = await startManagedUI(t, "stale-guest-fixture-site-key");
  const progress = `/cbt/runs/${jobId}`;
  for (const path of ["/cbt/run", progress]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 303);
    const login = new URL(response.headers.get("location"));
    assert.equal(login.origin + login.pathname, `${centralOrigin}/login`);
    const returnTo = new URL(login.searchParams.get("redirect"), centralOrigin);
    assert.equal(returnTo.searchParams.get("returnTo") ?? returnTo.pathname, "/cbt/locations");
  }
  const data = await fetch(origin + `${progress}/__data.json`, { redirect: "manual" });
  assert.deepEqual(await data.json(), {
    type: "redirect",
    location: `${centralOrigin}/login?redirect=%2Fcbt%2Flocations`,
  });
  const runApi = `${origin}/cbt/managed-api/runs`;
  const payload = JSON.stringify({
    url: "https://example.com/",
    browser: "chromium",
    timeout: 30_000,
    requestId: jobId,
  });
  const post = {
    method: "POST",
    headers: { origin, "content-type": "application/json", "cf-connecting-ip": "192.0.2.45" },
    body: payload,
  };
  assert.equal((await fetch(runApi, post)).status, 401);
  assert.equal((await fetch(`${runApi}/${jobId}`, { headers: post.headers })).status, 401);
  assert.equal((await fetch(`${runApi}/${jobId}/cancel`, post)).status, 401);
  assert.equal(
    (await fetch(origin + "/cbt/run", { headers: { cookie: "corridora_session=demo" } })).status,
    403,
  );
  const member = await fetch(runApi, {
    ...post,
    headers: { ...post.headers, cookie: "corridora_session=member" },
  });
  assert.equal(member.status, 202);
  assert.equal((await member.json()).run.id, jobId);
});

test("mounted run location gates pages and assets and uses central sign-in and scoped browser routes", {
  timeout: 40_000,
  skip:
    process.env.TELESCOPE_TEST_MOUNTED !== "true" && "Requires a build mounted at " + mountedBase,
}, async (t) => {
  const origin = await startManagedUI(t, "operator-fixture-site-key", true, mountedBase);
  const path = `${mountedBase}/run`;
  const progress = `${mountedBase}/runs/${jobId}`;
  const proxyHeaders = { "x-corridora-telescope-proxy-token": proxyToken };
  const signed = { ...proxyHeaders, cookie: "corridora_session=admin" };
  const visit = (pathname, headers) => fetch(origin + pathname, { headers, redirect: "manual" });
  for (const target of [path, progress, `${mountedBase}/health`, `${mountedBase}/favicon.svg`]) {
    assert.equal((await visit(target)).status, 404);
    assert.equal(
      (await visit(target, { "x-corridora-telescope-proxy-token": "x".repeat(proxyToken.length) }))
        .status,
      404,
    );
  }
  assert.equal((await visit("/cbt/run", proxyHeaders)).status, 404);
  const health = await visit(`${mountedBase}/health`, proxyHeaders);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    profile: "run-location",
    status: "ready",
    access: "operator",
  });
  assert.equal(
    (await visit(path, { ...proxyHeaders, cookie: "corridora_session=member" })).status,
    403,
  );
  const signIn = await visit(progress + "?source=test", proxyHeaders);
  assert.equal(signIn.status, 303);
  const login = new URL(signIn.headers.get("location"));
  assert.equal(login.origin, centralOrigin);
  assert.equal(login.pathname, "/login");
  assert.equal(login.searchParams.get("redirect"), progress + "?source=test");
  assert.deepEqual(signIn.headers.getSetCookie(), []);
  const pageResponse = await visit(path, signed);
  assert.equal(pageResponse.status, 200);
  const html = await pageResponse.text();
  assert.match(html, /<label[^>]*>URL</);
  assert.match(html, /\/logout\?\/submit/);
  const asset = html.match(/href="([^"]*\/_app\/immutable\/assets\/[^"]+\.css)"/)?.[1];
  assert.ok(asset?.startsWith(mountedBase));
  assert.equal((await visit(asset)).status, 404);
  const allowedAsset = await visit(asset, proxyHeaders);
  assert.equal(allowedAsset.status, 200);
  assert.equal(allowedAsset.headers.get("cache-control"), "private, no-store");
  assert.equal((await visit(`${progress}/__data.json`, signed)).status, 200);

  const runApi = `${mountedBase}/managed-api/runs`;
  const obsoleteHeaders = { ...proxyHeaders, "x-corridora-telescope-client-ip": "192.0.2.45" };
  await t.test(
    "mounted runs require central sign-in and accept ordinary members with a stale guest key configured",
    async (t) => {
      const location = await startManagedUI(t, "stale-guest-fixture-site-key", false, mountedBase);
      const health = await fetch(location + mountedBase + "/health", { headers: proxyHeaders });
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), {
        profile: "run-location",
        status: "ready",
        access: "account",
      });
      for (const destination of [
        path,
        progress + "?source=fixture",
        path + `?workspace=${organizationId}`,
      ]) {
        const response = await fetch(location + destination, {
          headers: proxyHeaders,
          redirect: "manual",
        });
        assert.equal(response.status, 303);
        const login = new URL(response.headers.get("location"));
        assert.equal(login.origin, centralOrigin);
        assert.equal(login.pathname, "/login");
        assert.equal(login.searchParams.get("redirect"), destination);
      }
      const data = await fetch(location + `${progress}/__data.json?workspace=${organizationId}`, {
        headers: proxyHeaders,
      });
      assert.deepEqual(await data.json(), {
        type: "redirect",
        location: `${centralOrigin}/login?redirect=${encodeURIComponent(`${progress}?workspace=${organizationId}`)}`,
      });
      const member = { ...proxyHeaders, cookie: "corridora_session=member" };
      const form = await fetch(location + path, { headers: member });
      assert.equal(form.status, 200);
      const html = await form.text();
      assert.match(html, /<label[^>]*>URL</);
      assert.doesNotMatch(
        html,
        /Guest verification|system administrators|stale-guest-fixture-site-key/,
      );
      assert.equal((await fetch(location + progress, { headers: member })).status, 200);
      assert.equal((await fetch(location + runApi + "/" + jobId, { headers: member })).status, 200);
      const scoped = await fetch(location + path + `?workspace=${organizationId}`, {
        headers: member,
      });
      assert.equal(scoped.status, 200);
      assert.match(await scoped.text(), /Storefront team/);
      assert.equal(
        (await fetch(location + path + `?workspace=${jobId}`, { headers: member })).status,
        403,
      );
      const scopedStatus = await fetch(location + runApi + "/" + jobId, {
        headers: { ...member, "x-corridora-tenant-id": organizationId },
      });
      assert.equal(scopedStatus.status, 200);
      assert.equal((await scopedStatus.json()).run.name, "Organization run");
      assert.equal(
        (await fetch(location + runApi + "/" + jobId, { headers: obsoleteHeaders })).status,
        401,
      );
      for (const suffix of ["", `/${jobId}/cancel`]) {
        assert.equal(
          (
            await fetch(location + runApi + suffix, {
              method: "POST",
              headers: { ...obsoleteHeaders, origin: location, "content-type": "application/json" },
              body: "{}",
            })
          ).status,
          401,
        );
      }
      const signedPost = {
        method: "POST",
        headers: { ...member, origin: location, "content-type": "application/json" },
      };
      assert.equal(
        (
          await fetch(location + runApi, {
            ...signedPost,
            body: JSON.stringify({
              url: "https://example.com/",
              browser: "chromium",
              timeout: 30_000,
              requestId: jobId,
            }),
          })
        ).status,
        202,
      );
      const cancellation = await fetch(location + runApi + `/${jobId}/cancel`, signedPost);
      assert.equal(cancellation.status, 200);
      assert.equal((await cancellation.json()).run.status, "cancelled");
      const demo = { ...proxyHeaders, cookie: "corridora_session=demo" };
      assert.equal((await fetch(location + path, { headers: demo })).status, 403);
      assert.equal((await fetch(location + runApi + "/" + jobId, { headers: demo })).status, 403);
      const expired = await fetch(location + runApi + "/" + jobId, {
        headers: { ...obsoleteHeaders, cookie: "corridora_session=expired" },
      });
      assert.equal(expired.status, 401);
      assert.deepEqual(await expired.json(), {
        error: "Your Corridora session has expired. Sign in again.",
      });
    },
  );

  await t.test(
    "the browser opts in and copies a published report link without workspace scope",
    { skip: !playwright },
    async (t) => {
      const browser = await playwright.chromium.launch({ channel: "chrome" });
      t.after(() => browser.close());
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
          value: {
            async writeText(value) {
              window.copiedPublicReportLink = value;
            },
          },
        });
      });
      let submitted = false;
      let statusChecked = false;
      let centralNavigation = false;
      const scope = `?workspace=${organizationId}`;
      const resultId = `2026_11_30_01_02_03_${jobId}`;
      const run = {
        id: jobId,
        status: "passed",
        url: "https://example.com/",
        browser: "chromium",
        name: null,
      };
      await page.route(`${centralOrigin}/**`, async (route) => {
        const { pathname, search } = new URL(route.request().url());
        if (pathname === "/cbt/locations") {
          centralNavigation = route.request().isNavigationRequest();
          assert.equal(search, scope);
          return route.fulfill({
            contentType: "text/html",
            body: `<h1>Select location</h1><a href="${path}${scope}">Configure test</a>`,
          });
        }
        if (pathname === `${mountedBase}/managed-api/runs`) {
          assert.equal(route.request().headers()["x-corridora-tenant-id"], organizationId);
          assert.equal(route.request().postDataJSON().publicResult, true);
          submitted = true;
          return route.fulfill({ status: 202, json: { run } });
        }
        if (pathname === `${mountedBase}/managed-api/runs/${jobId}`) {
          assert.equal(route.request().headers()["x-corridora-tenant-id"], organizationId);
          statusChecked = true;
          return route.fulfill({
            json: {
              run: {
                ...run,
                publicResult: true,
                publication: { status: "saved", resultId, isPublic: true },
              },
            },
          });
        }
        if (!pathname.startsWith(`${mountedBase}/`)) return route.fulfill({ status: 404 });
        const response = await route.fetch({
          url: origin + pathname + search,
          headers: { ...route.request().headers(), ...signed },
          maxRedirects: 0,
        });
        return route.fulfill({ response });
      });
      assert.equal((await page.goto(centralOrigin + path)).status(), 200);
      await chooseEssentialOnly(page);
      await page.getByRole("textbox", { name: "URL", exact: true }).fill(run.url);
      await page.getByRole("combobox", { name: "Workspace", exact: true }).click();
      await page.getByRole("option", { name: "Storefront team", exact: true }).click();
      await page.waitForURL(centralOrigin + path + scope);
      const visibility = page.getByRole("checkbox", { name: "Make test public", exact: true });
      assert.equal(await visibility.isChecked(), false);
      const urlBounds = await page.getByRole("textbox", { name: "URL", exact: true }).boundingBox();
      const visibilityBounds = await visibility.boundingBox();
      assert.ok(
        urlBounds && visibilityBounds && visibilityBounds.y >= urlBounds.y + urlBounds.height,
      );
      await visibility.check();
      await page.getByRole("button", { name: "Run test", exact: true }).click();
      await page.waitForURL(centralOrigin + progress + scope);
      await page.getByText("Completed", { exact: true }).waitFor();
      assert.ok(submitted && statusChecked);
      const publicLink = `${centralUrl}/${resultId}`;
      assert.equal(
        await page.getByRole("textbox", { name: "Public report link", exact: true }).inputValue(),
        publicLink,
      );
      assert.equal(
        await page.getByRole("link", { name: "View saved result" }).getAttribute("href"),
        publicLink + scope,
      );
      await page.getByRole("button", { name: "Copy Public report link" }).click();
      await page.getByText("Copied.", { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.copiedPublicReportLink), publicLink);
      await page.goBack();
      await page.waitForURL(centralOrigin + path + scope);
      assert.equal(await visibility.isChecked(), false);
      await page.goForward();
      await page.waitForURL(centralOrigin + progress + scope);
      await page.getByRole("link", { name: "Run another test", exact: true }).click();
      await page.getByRole("heading", { name: "Select location" }).waitFor();
      assert.ok(centralNavigation);
      await page.getByRole("link", { name: "Configure test", exact: true }).click();
      assert.equal(await visibility.isChecked(), false);
    },
  );

  await t.test(
    "the browser shows a failed account run without a saved report",
    { skip: !playwright },
    async (t) => {
      const location = await startManagedUI(t, "", false, mountedBase);
      const browser = await playwright.chromium.launch({ channel: "chrome" });
      t.after(() => browser.close());
      const page = await browser.newPage({ serviceWorkers: "block" });
      const memberHeaders = { ...proxyHeaders, cookie: "corridora_session=member" };
      const run = {
        id: jobId,
        status: "scheduled",
        url: "https://example.com/checkout?session=private",
        browser: "chromium",
        name: "Checkout",
        createdAt: "2026-12-01T14:15:00.000Z",
      };
      await page.route(`${centralOrigin}/**`, async (route) => {
        const { pathname, search } = new URL(route.request().url());
        if (pathname === runApi) return route.fulfill({ status: 202, json: { run } });
        if (pathname === `${runApi}/${jobId}`)
          return route.fulfill({ json: { run: { ...run, status: "failed" } } });
        if (!pathname.startsWith(`${mountedBase}/`)) return route.fulfill({ status: 404 });
        return route.fulfill({
          response: await route.fetch({
            url: location + pathname + search,
            headers: { ...route.request().headers(), ...memberHeaders },
            maxRedirects: 0,
          }),
        });
      });
      assert.equal((await page.goto(centralOrigin + path)).status(), 200);
      await chooseEssentialOnly(page);
      await page.getByRole("textbox", { name: "URL", exact: true }).fill(run.url);
      await page.getByRole("button", { name: "Run test", exact: true }).click();
      await page.waitForURL(centralOrigin + progress);
      await page.getByText("Failed", { exact: true }).waitFor();
      assert.equal(await page.getByRole("link", { name: "View saved result" }).count(), 0);
      assert.equal(
        await page.getByRole("link", { name: "Workspace results" }).getAttribute("href"),
        centralUrl,
      );
      await page.reload();
      await page.getByText("Failed", { exact: true }).waitFor();
    },
  );
});

test("a signed-in retry keeps the same request ID and links to the saved result", {
  timeout: 40_000,
  skip: !playwright && "Install Playwright to run browser integration.",
}, async (t) => {
  const origin = await startManagedUI(t, "stale-guest-fixture-site-key");
  const browser = await playwright.chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const context = await browser.newContext();
  await context.addCookies([{ name: "corridora_session", value: "member", url: origin }]);
  const page = await context.newPage();
  const submissions = [];
  const resultId = `2026_11_30_01_02_03_${jobId}`;
  const run = {
    id: jobId,
    status: "passed",
    url: "https://example.com/",
    browser: "safari",
    name: null,
    publication: { status: "saved", resultId },
  };
  await page.route(`${origin}/cbt/managed-api/runs`, async (route) => {
    submissions.push(route.request().postDataJSON());
    if (submissions.length === 1) {
      await route.fulfill({
        status: 503,
        json: { error: "Temporarily unable to schedule this test." },
      });
      return;
    }
    await route.fulfill({ status: 202, json: { run } });
  });
  await page.route(`${origin}/cbt/managed-api/runs/${jobId}`, (route) =>
    route.fulfill({ json: { run } }),
  );
  assert.equal((await page.goto(origin + "/cbt/run")).status(), 200);
  await chooseEssentialOnly(page);
  const button = page.getByRole("button", { name: "Run test", exact: true });
  await page.getByRole("textbox", { name: "URL", exact: true }).fill(run.url);
  const advanced = page.getByText("Advanced settings", { exact: true });
  await advanced.click();
  await page.getByRole("tab", { name: "Throttling", exact: true }).click();
  const cpu = page.getByRole("spinbutton", { name: "CPU slowdown (emulated)" });
  await cpu.fill("2.5");
  await page.getByRole("combobox", { name: "Browser", exact: true }).click();
  const browserOptions = page.getByRole("listbox", { name: "Browser suggestions", exact: true });
  assert.deepEqual(await browserOptions.getByRole("option").allTextContents(), [
    "Chromium",
    "Google Chrome",
    "Google Chrome Beta",
    "Chrome Canary",
    "Microsoft Edge",
    "Firefox",
    "Safari (WebKit)",
  ]);
  await browserOptions.getByRole("option", { name: "Safari (WebKit)", exact: true }).click();
  assert.equal(await cpu.isVisible(), false);
  await button.click();
  await page.getByText("Temporarily unable to schedule this test.", { exact: true }).waitFor();
  await button.click();
  await page.waitForURL(`${origin}/cbt/runs/${jobId}`);
  await page.getByText("Completed", { exact: true }).waitFor();
  await page.getByText("Uploaded", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("link", { name: "View saved result" }).getAttribute("href"),
    `${centralUrl}/${resultId}`,
  );
  assert.equal(
    await page.getByRole("textbox", { name: "Public report link", exact: true }).count(),
    0,
  );
  await page.getByText("Saved to your Corridora account.", { exact: true }).waitFor();
  await page.getByText("https://example.com/ · Safari (WebKit)", { exact: true }).waitFor();
  const [first, second] = submissions;
  assert.equal(submissions.length, 2);
  assert.match(first.requestId, /^[a-f0-9-]{36}$/);
  assert.equal(first.browser, "safari");
  assert.equal(first.publicResult, false);
  assert.equal(first.width, undefined);
  assert.equal(first.height, undefined);
  assert.equal(first.cpuThrottle, undefined);
  assert.equal(first.turnstile_token, undefined);
  assert.deepEqual(second, first);
});

test("managed operator location requires an administrator and follows capture publication", {
  timeout: 35_000,
}, async (t) => {
  const origin = await startManagedUI(t, "", true);
  const read = (path, identity) =>
    fetch(origin + path, {
      redirect: "manual",
      headers: identity ? { cookie: `corridora_session=${identity}` } : {},
    });
  const anonymous = await read("/cbt/run");
  assert.equal(anonymous.status, 303);
  assert.equal(new URL(anonymous.headers.get("location")).origin, centralOrigin);
  assert.equal((await read(`/cbt/managed-api/runs/${jobId}`)).status, 401);
  for (const identity of ["member", "demo"]) {
    assert.equal((await read("/cbt/run", identity)).status, 403);
    assert.equal((await read(`/cbt/managed-api/runs/${jobId}`, identity)).status, 403);
  }
  const form = await read("/cbt/run", "admin");
  assert.equal(form.status, 200);
  assert.doesNotMatch(
    await form.text(),
    /Guest verification is temporarily unavailable|captures stay on this server/,
  );

  await t.test(
    "progress polls through upload and links only the confirmed report",
    { skip: !playwright && "Install Playwright to run browser integration." },
    async (t) => {
      const browser = await playwright.chromium.launch({ channel: "chrome" });
      t.after(() => browser.close());
      const context = await browser.newContext();
      await context.addCookies([{ name: "corridora_session", value: "admin", url: origin }]);
      const page = await context.newPage();
      const resultId = `2026_11_30_01_02_03_${jobId}`;
      const run = {
        id: jobId,
        status: "passed",
        url: "https://example.com/",
        browser: "chromium",
        name: null,
      };
      let checks = 0;
      await page.route(`${origin}/cbt/managed-api/runs/${jobId}`, async (route) => {
        checks++;
        if (checks === 2) {
          await route.fulfill({ status: 503, json: { error: "Could not check upload progress." } });
          return;
        }
        await route.fulfill({
          json: {
            run: {
              ...run,
              publicResult: true,
              publication:
                checks === 1
                  ? { status: "pending" }
                  : { status: "saved", resultId, isPublic: true },
            },
          },
        });
      });
      assert.equal((await page.goto(`${origin}/cbt/runs/${jobId}`)).status(), 200);
      await chooseEssentialOnly(page);
      await page.getByText("Completed", { exact: true }).waitFor();
      await page.getByText("Uploading to Corridora", { exact: true }).waitFor();
      assert.equal(await page.getByRole("link", { name: "View saved result" }).count(), 0);
      assert.equal(
        await page.getByRole("textbox", { name: "Public report link", exact: true }).count(),
        0,
      );
      await page.getByText("Could not check upload progress.", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Check again" }).click();
      await page.getByText("Uploaded", { exact: true }).waitFor();
      await page.getByText("Saved to your Corridora account.", { exact: true }).waitFor();
      assert.equal(
        await page.getByRole("link", { name: "View saved result" }).getAttribute("href"),
        `${centralUrl}/${resultId}?view=owner`,
      );
      assert.equal(
        await page.getByRole("textbox", { name: "Public report link", exact: true }).inputValue(),
        `${centralUrl}/${resultId}`,
      );
      assert.equal(checks, 3);
    },
  );

  await t.test(
    "advanced tabs preserve settings, surface invalid fields, and submit the full configuration",
    { skip: !playwright && "Install Playwright to run browser integration." },
    async (t) => {
      const browser = await playwright.chromium.launch({ channel: "chrome" });
      t.after(() => browser.close());
      const context = await browser.newContext();
      await context.addCookies([{ name: "corridora_session", value: "admin", url: origin }]);
      const page = await context.newPage();
      const siblingId = "8e017a09-8da4-40ae-8442-65299d0b8431";
      const resultId = (id) => `2026_11_30_01_02_03_${id}`;
      const run = {
        id: jobId,
        status: "running",
        url: "https://example.com/",
        browser: "chromium",
        name: "Grouped capture",
        repeatView: true,
        runCount: 2,
      };
      const firstRun = {
        ...run,
        runNumber: 1,
        status: "passed",
        publication: { status: "saved", resultId: resultId(jobId) },
      };
      const secondRun = { ...run, id: siblingId, runNumber: 2 };
      let submitted;
      let submissions = 0;
      let checks = 0;
      await page.route(`${origin}/cbt/managed-api/runs`, async (route) => {
        submissions++;
        submitted = route.request().postDataJSON();
        await route.fulfill({
          status: 202,
          json: { acceptedCharge: 12, run, runs: [firstRun, secondRun] },
        });
      });
      await page.route(`${origin}/cbt/managed-api/runs/${jobId}`, async (route) => {
        checks++;
        await route.fulfill({
          json:
            checks === 1
              ? { run, runs: [firstRun, secondRun] }
              : {
                  run: { ...run, status: "passed", publication: { status: "saved" } },
                  runs: [
                    firstRun,
                    {
                      ...secondRun,
                      status: "passed",
                      publication: { status: "saved", resultId: resultId(siblingId) },
                    },
                  ],
                },
        });
      });

      assert.equal((await page.goto(origin + "/cbt/run")).status(), 200);
      await chooseEssentialOnly(page);
      const allowance = page.getByRole("status", { name: "Tests remaining" });
      await page.waitForFunction(
        () => document.querySelector('[aria-label="Tests remaining"] dd')?.textContent === "93",
      );
      assert.deepEqual(await allowance.locator("dd").allTextContents(), ["93", "935"]);
      const charge = page.getByRole("region", { name: "Run charge" });
      assert.deepEqual(await charge.locator("dd").allTextContents(), ["1", "0", "0", "0", "1"]);
      const start = page.getByRole("button", { name: "Run test", exact: true });
      assert.equal(
        await charge.locator(":scope > header").getByRole("button", { name: "Run test", exact: true }).count(),
        1,
      );
      assert.equal(await charge.evaluate((panel) => panel.classList.contains("panel")), true);
      const setup = page.getByRole("region", { name: "Test setup", exact: true });
      assert.equal(await setup.getByRole("region", { name: "Run charge", exact: true }).count(), 0);
      const setupBox = await setup.boundingBox();
      assert.ok((await charge.boundingBox()).y >= setupBox.y + setupBox.height);
      const runs = page.getByRole("tabpanel", { name: "# runs", exact: true });
      const throttling = page.getByRole("tabpanel", { name: "Throttling", exact: true });
      const scripting = page.getByRole("tabpanel", { name: "Scripting", exact: true });
      const summary = page.getByText("Advanced settings", { exact: true });
      const advanced = page.locator("details").filter({ has: summary });
      const tabs = advanced.getByRole("tablist", { name: "Advanced settings", exact: true });
      const runsTab = tabs.getByRole("tab", { name: "# runs", exact: true });
      const throttlingTab = tabs.getByRole("tab", { name: "Throttling", exact: true });
      const scriptingTab = tabs.getByRole("tab", { name: "Scripting", exact: true });
      assert.equal(await advanced.getAttribute("open"), null);
      assert.equal(
        await page.getByRole("combobox", { name: "Browser", exact: true }).isVisible(),
        true,
      );
      assert.equal(
        await page.getByRole("checkbox", { name: "Make test public" }).isVisible(),
        true,
      );
      assert.deepEqual(
        await page
          .locator("form label")
          .filter({ has: page.getByRole("checkbox") })
          .allTextContents()
          .then((labels) => labels.map((label) => label.trim())),
        ["Run Lighthouse audit", "Repeat view", "Make test public"],
      );
      const extras = page.getByRole("group", { name: "Extra", exact: true });
      assert.equal(await extras.getByRole("checkbox").count(), 3);
      const helpText = [
        ["Run Lighthouse audit", "One additional run unit per submitted test group. Audits the starting page separately in Chromium with a desktop preset and simulated throttling."],
        ["Repeat view", "Run again with a warm browser cache. Each repeat view uses one additional run unit."],
        ["Make test public", "Anyone with the link can view the report’s metrics and captured visuals."],
      ];
      for (const [label, description] of helpText) {
        const help = extras.getByRole("button", { name: `About ${label}`, exact: true });
        assert.equal(await help.textContent(), "?");
        await help.click();
        const tooltip = page.getByRole("tooltip");
        await tooltip.waitFor({ state: "visible" });
        assert.equal((await tooltip.textContent()).trim(), description);
        assert.equal(await extras.getByRole("checkbox", { name: label, exact: true }).isChecked(), false);
        await help.press("Escape");
        await tooltip.waitFor({ state: "hidden" });
      }
      assert.equal(submissions, 0);
      assert.equal(
        await page.getByRole("spinbutton", { name: "Number of runs" }).isVisible(),
        false,
      );
      assert.equal(await page.getByRole("spinbutton", { name: "Width" }).isVisible(), false);
      await page.getByRole("textbox", { name: "URL", exact: true }).fill(run.url);
      await page.getByRole("textbox", { name: "Test name" }).fill(run.name);
      await summary.click();
      assert.deepEqual(await tabs.getByRole("tab").allTextContents(), [
        "# runs",
        "Throttling",
        "Requests",
        "Browser",
        "Scripting",
        "Bulk testing",
      ]);
      assert.equal(await runsTab.getAttribute("aria-selected"), "true");
      assert.equal(await throttling.isVisible(), false);
      assert.equal(await scripting.isVisible(), false);
      const originalViewport = page.viewportSize();
      for (const viewport of [originalViewport, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport);
        await throttlingTab.click();
        const referenceHeight = (await advanced.boundingBox()).height;
        const referenceBottom = (await charge.boundingBox()).y;
        for (const tab of await tabs.getByRole("tab").all()) {
          await tab.click();
          assert.ok(
            Math.abs((await advanced.boundingBox()).height - referenceHeight) < 1,
            `${await tab.textContent()} keeps the Throttling height at ${viewport.width}px`,
          );
          assert.ok(Math.abs((await charge.boundingBox()).y - referenceBottom) < 1);
        }
      }
      await page.setViewportSize(originalViewport);
      await runsTab.click();
      const timeout = runs.getByRole("spinbutton", { name: "Timeout" });
      await timeout.fill("121");
      await runsTab.press("ArrowRight");
      assert.equal(await throttlingTab.getAttribute("aria-selected"), "true");
      assert.equal(await timeout.isVisible(), false);
      await summary.click();
      assert.equal(await advanced.getAttribute("open"), null);
      await start.click();
      await timeout.waitFor({ state: "visible" });
      assert.equal(await runsTab.getAttribute("aria-selected"), "true");
      assert.equal(await timeout.evaluate((element) => document.activeElement === element), true);
      assert.equal(submissions, 0);
      await timeout.fill("45");
      await runs.getByRole("spinbutton", { name: "Number of runs" }).fill("2");
      await page.getByRole("checkbox", { name: "Repeat view", exact: true }).check();
      await throttlingTab.click();
      await throttling.getByRole("spinbutton", { name: "Width" }).fill("1280");
      assert.ok(await start.isEnabled());
      await throttling.getByRole("spinbutton", { name: "Height" }).fill("720");
      await throttling.getByRole("spinbutton", { name: "CPU slowdown (emulated)" }).fill("2.5");
      assert.equal(
        await throttling
          .getByText("1 uses normal CPU speed. 2 uses 1/2 normal CPU speed.", { exact: true })
          .isVisible(),
        true,
      );
      await scriptingTab.click();
      const addStep = scripting.getByRole("button", { name: "Add step" });
      await addStep.click();
      const dialog = page.getByRole("dialog", { name: "Add script step" });
      const confirmStep = dialog.getByRole("button", { name: "Add step", exact: true });
      await dialog.getByRole("textbox", { name: "Page URL or path" }).fill("/cancelled");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      assert.equal(await scripting.getByRole("group", { name: "Step 1" }).count(), 0);
      assert.deepEqual(await charge.locator("dd").allTextContents(), ["2", "2", "0", "0", "4"]);
      await addStep.click();
      await dialog.getByRole("textbox", { name: "Page URL or path" }).fill("//example.test/other");
      assert.ok(await confirmStep.isDisabled());
      await dialog.getByRole("textbox", { name: "Page URL or path" }).fill("/products");
      await confirmStep.click();
      const firstStep = page.getByRole("group", { name: "Step 1" });
      for (const [index, label, selector] of [
        [2, "Click", "#checkout"],
        [3, "Wait for an element", ".summary"],
      ]) {
        await addStep.click();
        await dialog.getByRole("combobox", { name: "Action" }).click();
        await page.getByRole("option", { name: label, exact: true }).click();
        await dialog.getByRole("textbox", { name: "CSS selector" }).fill(selector);
        await confirmStep.click();
      }
      assert.deepEqual(await charge.locator("dd").allTextContents(), ["2", "2", "4", "0", "8"]);
      const scriptText = scripting.getByRole("textbox", { name: "Script text", exact: true });
      const textBox = await scriptText.boundingBox();
      const guidedBox = await scripting
        .getByRole("group", { name: "Guided steps", exact: true })
        .boundingBox();
      assert.ok(Math.abs(textBox.width - guidedBox.width) < 2);
      assert.ok(textBox.y >= guidedBox.y + guidedBox.height);
      assert.equal(
        await scriptText.inputValue(),
        "navigate /products\nclick #checkout\nwait .summary",
      );
      const invalidText = "navigate /plans\nevaluate alert(1)";
      await scriptText.fill(invalidText);
      await scripting
        .getByText("Line 2 must start with navigate, click, or wait.", { exact: true })
        .waitFor();
      assert.ok(await start.isDisabled());
      assert.ok(await addStep.isDisabled());
      assert.equal(await scriptText.inputValue(), invalidText);
      assert.equal(
        await firstStep.getByRole("textbox", { name: "Page URL or path" }).inputValue(),
        "/products",
      );
      assert.equal(submissions, 0);

      await scriptText.fill("");
      assert.equal(await firstStep.count(), 0);
      assert.deepEqual(await charge.locator("dd").allTextContents(), ["2", "2", "0", "0", "4"]);
      assert.ok(await start.isEnabled());
      await scriptText.fill("navigate /plans\nclick #checkout\n\nwait .summary\nnavigate /receipt");
      assert.equal(
        await firstStep.getByRole("textbox", { name: "Page URL or path" }).inputValue(),
        "/plans",
      );
      assert.equal(
        await scripting
          .getByRole("group", { name: "Step 4" })
          .getByRole("textbox", { name: "Page URL or path" })
          .inputValue(),
        "/receipt",
      );
      const checkout = 'button[data-action="checkout now"]';
      await scripting
        .getByRole("group", { name: "Step 2" })
        .getByRole("textbox", { name: "CSS selector" })
        .fill(checkout);
      assert.equal(
        await scriptText.inputValue(),
        `navigate /plans\nclick ${checkout}\nwait .summary\nnavigate /receipt`,
      );
      assert.deepEqual(await charge.locator("dd").allTextContents(), ["2", "2", "8", "0", "12"]);
      await throttlingTab.click();
      assert.equal(
        await throttling.getByRole("spinbutton", { name: "Width" }).inputValue(),
        "1280",
      );
      assert.equal(await scripting.isVisible(), false);
      await scriptingTab.click();
      assert.equal(
        await scriptText.inputValue(),
        `navigate /plans\nclick ${checkout}\nwait .summary\nnavigate /receipt`,
      );
      await runsTab.click();
      assert.equal(await timeout.inputValue(), "45");
      await start.click();
      await page.waitForURL(`${origin}/cbt/runs/${jobId}`);
      assert.equal(submissions, 1);
      assert.equal(submitted.runCount, 2);
      assert.equal(submitted.repeatView, true);
      assert.equal(submitted.timeout, 45_000);
      assert.equal(submitted.width, 1280);
      assert.equal(submitted.height, 720);
      assert.equal(submitted.cpuThrottle, 2.5);
      assert.deepEqual(submitted.scriptSteps, [
        { type: "navigate", url: "/plans" },
        { type: "click", selector: checkout },
        { type: "wait", selector: ".summary" },
        { type: "navigate", url: "/receipt" },
      ]);

      const firstReport = page.getByRole("region", { name: "Run 1", exact: true });
      const secondReport = page.getByRole("region", { name: "Run 2", exact: true });
      await secondReport.getByText("Running", { exact: true }).waitFor();
      assert.equal(
        await firstReport.getByRole("link", { name: "View saved result" }).getAttribute("href"),
        `${centralUrl}/${resultId(jobId)}`,
      );
      assert.equal(await secondReport.getByRole("link", { name: "View saved result" }).count(), 0);
      await secondReport.getByText("Uploaded", { exact: true }).waitFor();
      assert.equal(
        await secondReport.getByRole("link", { name: "View saved result" }).getAttribute("href"),
        `${centralUrl}/${resultId(siblingId)}`,
      );
      assert.equal(checks, 2);
    },
  );
});
