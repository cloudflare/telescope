import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatTelescopeScriptText,
  parseTelescopeScriptText,
} from "../src/lib/shared/telescope-run-options.ts";
import { relayManagedRun, runLocationAccess } from "../src/lib/server/managed-runs.ts";

const jobId = "8e017a09-8da4-40ae-8442-65299d0b8430";
const siblingId = "8e017a09-8da4-40ae-8442-65299d0b8431";
const origin = "https://runner.example.test";
const apiOrigin = "https://api.example.test";
const token = "test-fixture-for-managed-run-relay";
const signedSession = "signed.session";
const managed = {
  TELESCOPE_LOCAL_BROWSERS: "chrome,chromium",
  TELESCOPE_LOCAL_PROFILE: "run-location",
  TELESCOPE_LOCAL_MANAGED_RUNS: "true",
  TELESCOPE_MANAGED_RELAY_TOKEN: token,
  CORRIDORA_API_URL: apiOrigin,
};
const draft = {
  url: "https://www.example.test/",
  browser: "chromium",
  timeout: 30_000,
  requestId: jobId,
};
const run = {
  id: jobId,
  status: "scheduled",
  url: draft.url,
  browser: draft.browser,
  timeout: draft.timeout,
  name: null,
  createdAt: "2026-11-29T20:00:00.000Z",
};

function submit(body = draft, headers = {}) {
  return new Request(origin + "/cbt/managed-api/runs", {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "cf-connecting-ip": "192.0.2.45",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

test("script text preserves ordered actions and selector spaces within the managed submission contract", () => {
  const selector = 'main button[aria-label="Add to cart"]';
  const steps = [
    { type: "navigate", url: "/products?sort=price" },
    { type: "click", selector },
    { type: "wait", selector: "#summary" },
  ];
  assert.deepEqual(
    parseTelescopeScriptText(
      `  navigate /products?sort=price\r\n\r\nclick\t${selector}  \r\nwait #summary\r\n`,
    ),
    { steps },
  );
  const formatted = formatTelescopeScriptText([
    { type: "navigate", value: " /products?sort=price " },
    { type: "click", value: selector },
    { type: "wait", value: "#summary" },
  ]);
  assert.equal(formatted, `navigate /products?sort=price\nclick ${selector}\nwait #summary`);
  assert.deepEqual(parseTelescopeScriptText(formatted), { steps });
  assert.deepEqual(parseTelescopeScriptText("   \n\r\n"), { steps: [] });
  assert.equal(formatTelescopeScriptText([{ type: "navigate", value: "" }]), "navigate");

  for (const [text, message] of [
    ["navigate", /HTTP\(S\).*line 1/],
    ["\n\nnavigate //example.test", /HTTP\(S\).*line 3/],
    ["click div >> text=value", /CSS selector on line 1/],
    ["wait", /CSS selector on line 1/],
    [
      "navigate /products\nevaluate document.title",
      /Line 2 must start with navigate, click, or wait/,
    ],
    [`click .${"a".repeat(512)}`, /512 characters/],
    ["wait main\n".repeat(11), /up to 10 scripted steps/],
  ]) {
    const result = parseTelescopeScriptText(text);
    assert.equal(result.steps, null);
    assert.match(result.error, message);
  }
});

test("a managed location requires an account even with stale guest configuration", () => {
  const stale = { ...managed, TELESCOPE_TURNSTILE_SITE_KEY: "  fixture-site-key  " };
  assert.equal(runLocationAccess(stale), "account");
  assert.equal(
    runLocationAccess({ ...stale, TELESCOPE_MANAGED_OPERATOR_ONLY: "true" }),
    "operator",
  );
  assert.equal(runLocationAccess({ ...stale, TELESCOPE_LOCAL_MANAGED_RUNS: "false" }), "operator");
  assert.equal(runLocationAccess(managed), "account");
});

test("quota reads keep credentials private, forward workspace scope and reject malformed upstream balances", async () => {
  const quota = {
    daily: { limit: "100", used: 12, resetsAt: "2026-12-04T00:00:00Z" },
    monthly: { limit: null, used: 110, resetsAt: "2027-01-01T00:00:00Z" },
  };
  const workspace = siblingId;
  const request = new Request(origin + "/cbt/managed-api/quota", {
    headers: { "x-corridora-tenant-id": workspace },
  });
  assert.equal((await relayManagedRun(request, "quota", managed)).status, 401);
  const response = await relayManagedRun(
    request,
    "quota",
    managed,
    signedSession,
    async (url, options) => {
      assert.equal(url.href, apiOrigin + "/web/api/v1/cbt/quota");
      assert.equal(options.method, "GET");
      assert.equal(options.body, undefined);
      assert.equal(options.headers.get("x-corridora-tenant-id"), workspace);
      assert.equal(options.headers.get("cookie"), "corridora_session=" + signedSession);
      return Response.json({ quota, relayToken: token, userId: "private", quotaSecret: "private" });
    },
  );
  assert.deepEqual(await response.json(), { quota });
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const malformed = await relayManagedRun(request, "quota", managed, signedSession, async () =>
    Response.json({ quota: { ...quota, daily: { ...quota.daily, used: -1 } } }),
  );
  assert.equal(malformed.status, 503);
  assert.equal(
    (
      await relayManagedRun(
        new Request(origin + "/cbt/managed-api/quota", { method: "POST" }),
        "quota",
        managed,
        signedSession,
      )
    ).status,
    404,
  );
});

test("registered submissions use the fixed central route and its server-owned session", async () => {
  const response = await relayManagedRun(
    submit(draft, {
      cookie: "corridora_session=untrusted",
      authorization: "Bearer unrelated",
      "x-telescope-client-ip": "198.51.100.1",
    }),
    "runs",
    managed,
    signedSession,
    async (url, options) => {
      assert.equal(url.href, apiOrigin + "/web/api/v1/cbt/runs");
      assert.deepEqual(JSON.parse(options.body), draft);
      assert.equal(options.redirect, "error");
      assert.equal(options.headers.get("authorization"), "Bearer " + token);
      assert.equal(options.headers.get("x-telescope-client-ip"), null);
      assert.equal(options.headers.get("cookie"), "corridora_session=" + signedSession);
      return Response.json(
        { run: { ...run, localTestId: jobId }, runnerToken: token },
        { status: 202 },
      );
    },
  );
  assert.equal(response.status, 202);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { run: { ...run, cancelRequested: false } });
});

test("managed submissions forward only boolean public-result preferences", async () => {
  for (const publicResult of [true, false]) {
    const response = await relayManagedRun(
      submit({ ...draft, publicResult }),
      "runs",
      managed,
      signedSession,
      async (_url, options) => {
        assert.equal(JSON.parse(options.body).publicResult, publicResult);
        return Response.json({ run: { ...run, publicResult } });
      },
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).run.publicResult, publicResult || undefined);
  }
  for (const publicResult of ["true", 1, null]) {
    const response = await relayManagedRun(
      submit({ ...draft, publicResult }),
      "runs",
      managed,
      signedSession,
      () => assert.fail("An invalid public-result preference reached the central API"),
    );
    assert.equal(response.status, 400);
  }
});

test("managed relay forwards bounded viewport and CPU options and returns them in run status", async () => {
  const environment = { ...managed, TELESCOPE_LOCAL_BROWSERS: "chromium,firefox" };
  const captureSettings = { width: 8192, height: 1, cpuThrottle: 2.5 };
  const response = await relayManagedRun(
    submit({ ...draft, ...captureSettings }),
    "runs",
    environment,
    signedSession,
    async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), { ...draft, ...captureSettings });
      return Response.json({ run: { ...run, ...captureSettings } }, { status: 202 });
    },
  );
  assert.equal(response.status, 202);
  assert.deepEqual((await response.json()).run, {
    ...run,
    ...captureSettings,
    cancelRequested: false,
  });

  const firefoxDraft = { ...draft, browser: "firefox" };
  const defaults = await relayManagedRun(
    submit({ ...firefoxDraft, cpuThrottle: 1 }),
    "runs",
    environment,
    signedSession,
    async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), firefoxDraft);
      return Response.json({ run: { ...run, browser: "firefox" } });
    },
  );
  assert.equal(defaults.status, 200);

  for (const invalid of [
    { width: "200", height: 100 },
    { width: 200, height: 8193 },
    { width: 0, height: 100 },
    { width: 200.5, height: 100 },
    { cpuThrottle: 0.5 },
    { cpuThrottle: 100.1 },
    { cpuThrottle: null },
    { cpuThrottle: "2" },
    { browser: "firefox", cpuThrottle: 2 },
  ]) {
    const rejected = await relayManagedRun(
      submit({ ...draft, ...invalid }),
      "runs",
      environment,
      signedSession,
      () => assert.fail("Invalid capture options reached the central API"),
    );
    assert.equal(rejected.status, 400, JSON.stringify(invalid));
  }
});

test("mounted relays bind requests to the configured location without forwarding client IP", async () => {
  const locationBase = "/cbt/locations/fixture-region";
  const headers = {
    "x-corridora-telescope-client-ip": "192.0.2.64",
    "x-telescope-location-base": "/cbt/locations/injected",
    "cf-connecting-ip": "198.51.100.1",
  };
  const perform = async (_url, options) => {
    assert.equal(options.headers.get("x-telescope-client-ip"), null);
    assert.equal(options.headers.get("x-corridora-telescope-client-ip"), null);
    assert.equal(options.headers.get("x-telescope-location-base"), locationBase);
    return Response.json({ run });
  };
  const post = await relayManagedRun(
    submit(draft, headers),
    "runs",
    managed,
    signedSession,
    perform,
    locationBase,
  );
  assert.equal(post.status, 200);
  const path = `runs/${jobId}`;
  const read = new Request(`${origin}${locationBase}/managed-api/${path}`, { headers });
  assert.equal(
    (await relayManagedRun(read, path, managed, signedSession, perform, locationBase)).status,
    200,
  );
});

test("anonymous requests cannot submit, read progress, or cancel a managed run", async () => {
  const headers = {
    cookie: "corridora_session=untrusted",
    "x-corridora-telescope-client-ip": "192.0.2.45",
  };
  const never = () => assert.fail("An anonymous request reached the central API");
  const status = `runs/${jobId}`;
  const cancel = `${status}/cancel`;
  const operations = [
    [submit(draft, headers), "runs"],
    [new Request(`${origin}/cbt/managed-api/${status}`, { headers }), status],
    [
      new Request(`${origin}/cbt/managed-api/${cancel}`, {
        method: "POST",
        headers: { ...headers, origin },
      }),
      cancel,
    ],
  ];
  for (const [request, path] of operations) {
    const response = await relayManagedRun(request, path, managed, undefined, never);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
});

test("managed relay binds explicit organization scope to a signed-in session", async () => {
  const scope = { "x-corridora-tenant-id": siblingId };
  const never = async () => assert.fail("An unauthenticated or invalid workspace reached the API");
  assert.equal(
    (await relayManagedRun(submit(draft, scope), "runs", managed, undefined, never)).status,
    401,
  );
  assert.equal(
    (
      await relayManagedRun(
        submit(draft, { "x-corridora-tenant-id": "invalid" }),
        "runs",
        managed,
        "member",
        never,
      )
    ).status,
    400,
  );
  const perform = async (_url, options) => {
    assert.equal(options.headers.get("cookie"), "corridora_session=member");
    assert.equal(options.headers.get("x-corridora-tenant-id"), siblingId);
    return Response.json({ run });
  };
  assert.equal(
    (await relayManagedRun(submit(draft, scope), "runs", managed, "member", perform)).status,
    200,
  );
  const path = `runs/${jobId}`;
  const read = new Request(`${origin}/cbt/managed-api/${path}`, { headers: scope });
  assert.equal((await relayManagedRun(read, path, managed, "member", perform)).status, 200);
  const cancel = new Request(`${origin}/cbt/managed-api/${path}/cancel`, {
    method: "POST",
    headers: { ...scope, origin },
  });
  assert.equal(
    (await relayManagedRun(cancel, `${path}/cancel`, managed, "member", perform)).status,
    200,
  );
});

test("rejects unmanaged or insecure settings, invalid sessions, cross-origin posts, and unsupported input", async () => {
  const forbiddenFetch = () => assert.fail("invalid request reached Corridora API");
  const relay = (request, path = "runs", env = managed) =>
    relayManagedRun(request, path, env, signedSession, forbiddenFetch);
  assert.equal((await relay(submit(), "runs", {})).status, 404);
  assert.equal(
    (await relay(submit(), "runs", { ...managed, CORRIDORA_API_URL: "http://api.example.test" }))
      .status,
    503,
  );
  assert.equal((await relay(submit(), "../runner/claim")).status, 404);
  assert.equal(
    (await relayManagedRun(submit(), "runs", managed, "invalid; cookie=", forbiddenFetch)).status,
    401,
  );
  assert.equal((await relay(submit(draft, { origin: "https://wrong.example.test" }))).status, 403);
  assert.equal(
    (await relay(submit({ ...draft, uploadUrl: "https://wrong.example.test" }))).status,
    400,
  );
  assert.equal(
    (await relay(submit({ ...draft, turnstile_token: "obsolete-captcha-token" }))).status,
    400,
  );
  assert.equal((await relay(submit({ ...draft, name: "0".repeat(132_000) }))).status, 413);
});

test("relays only bounded declarative options for grouped runs", async () => {
  const never = () => assert.fail("Invalid run options reached Corridora API");
  const scriptSteps = [
    { type: "navigate", url: "/products" },
    { type: "click", selector: "#checkout" },
    { type: "wait", selector: ".summary" },
  ];
  for (const options of [
    { runCount: 0 },
    { runCount: 11 },
    { runCount: 1.5 },
    { repeatView: "true" },
    { scriptSteps: Array(11).fill(scriptSteps[0]) },
    { scriptSteps: [{ type: "navigate", url: "//another.example.test" }] },
    { scriptSteps: [{ type: "click", selector: ".test", code: "test()" }] },
  ]) {
    assert.equal(
      (
        await relayManagedRun(
          submit({ ...draft, ...options }),
          "runs",
          managed,
          signedSession,
          never,
        )
      ).status,
      400,
    );
  }

  const advanced = { ...draft, runCount: 2, repeatView: true, scriptSteps };
  const response = await relayManagedRun(
    submit(advanced),
    "runs",
    managed,
    signedSession,
    async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), advanced);
      return Response.json(
        {
          run: { ...run, runCount: 2, repeatView: true, scriptSteps },
          acceptedCharge: 8,
          runs: [
            { ...run, runNumber: 1 },
            { ...run, id: siblingId, runNumber: 2, runnerToken: token },
          ],
        },
        { status: 202 },
      );
    },
  );
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    run: { ...run, cancelRequested: false, runCount: 2, repeatView: true },
    acceptedCharge: 8,
    runs: [
      { ...run, cancelRequested: false, runNumber: 1 },
      { ...run, id: siblingId, cancelRequested: false, runNumber: 2 },
    ],
  });
});

test("relays a valid ASCII URL and a full Unicode script within the central body limit", async () => {
  const scriptSteps = Array.from({ length: 10 }, () => ({
    type: "wait",
    selector: `.${"表".repeat(511)}`,
  }));
  const advanced = { ...draft, url: `${draft.url}${"a".repeat(2010)}`, scriptSteps };
  assert.ok(Buffer.byteLength(JSON.stringify(advanced)) > 16_384);
  const response = await relayManagedRun(
    submit(advanced),
    "runs",
    managed,
    signedSession,
    async (_url, options) => {
      assert.deepEqual(JSON.parse(options.body), advanced);
      return Response.json({ run }, { status: 202 });
    },
  );
  assert.equal(response.status, 202);
});

test("managed submissions forward only browsers installed at that location", async () => {
  const inventory = { ...managed, TELESCOPE_LOCAL_BROWSERS: "chromium,firefox,safari,canary" };
  const never = () => assert.fail("An unavailable browser reached Corridora API");
  assert.equal(
    (
      await relayManagedRun(
        submit({ ...draft, browser: "edge" }),
        "runs",
        inventory,
        signedSession,
        never,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await relayManagedRun(
        submit(),
        "runs",
        { ...managed, TELESCOPE_LOCAL_BROWSERS: "chromium,opera" },
        signedSession,
        never,
      )
    ).status,
    503,
  );
  for (const browser of ["firefox", "safari", "canary"]) {
    const response = await relayManagedRun(
      submit({ ...draft, browser }),
      "runs",
      inventory,
      signedSession,
      async (_url, options) => {
        assert.equal(JSON.parse(options.body).browser, browser);
        return Response.json({ run: { ...run, browser } }, { status: 202 });
      },
    );
    assert.equal(response.status, 202);
    assert.equal((await response.json()).run.browser, browser);
  }
});

test("projects upstream errors without exposing obsolete verification or private details", async () => {
  const cases = [
    [401, "unauthorized", "Your Corridora session has expired. Sign in again."],
    [403, "turnstile_required", "This test request is unavailable for this account or target."],
    [
      503,
      "turnstile_not_configured",
      "The run location is temporarily unavailable. Try again shortly.",
    ],
  ];
  for (const [status, error, message] of cases) {
    const response = await relayManagedRun(submit(), "runs", managed, signedSession, () =>
      Response.json({ error, message: "private upstream detail", token }, { status }),
    );
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { error: message });
  }
});

test("passes a server-owned session cookie and a bounded quota receipt", async () => {
  const window = { limit: "10", used: 10, resetsAt: "2026-11-30T00:00:00.000Z" };
  const quota = { daily: window, monthly: { ...window, limit: "50" } };
  const response = await relayManagedRun(
    submit(draft, { "cf-connecting-ip": "" }),
    "runs",
    managed,
    "signed.session",
    async (_url, options) => {
      assert.equal(options.headers.get("cookie"), "corridora_session=signed.session");
      assert.equal(options.headers.get("x-telescope-client-ip"), null);
      return Response.json(
        { message: "private data", quota },
        { status: 429, headers: { "retry-after": "4320" } },
      );
    },
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "4320");
  const data = await response.json();
  assert.deepEqual(data.quota, quota);
  assert.doesNotMatch(data.error, /private data/);
});

test("rejects a central response for another run and forwards a fixed cancellation", async () => {
  const path = `runs/${jobId}/cancel`;
  const request = () =>
    new Request(origin + "/cbt/managed-api/" + path, {
      method: "POST",
      headers: { origin, "cf-connecting-ip": "192.0.2.45" },
    });
  const relay = (perform) => relayManagedRun(request(), path, managed, signedSession, perform);
  const mismatch = await relay(() =>
    Response.json({ run: { ...run, id: "8e017a09-8da4-40ae-8442-65299d0b8431" } }),
  );
  assert.equal(mismatch.status, 503);
  const response = await relay((url, options) => {
    assert.equal(url.href, apiOrigin + "/web/api/v1/cbt/" + path);
    assert.equal(options.body, "{}");
    return Response.json({ run: { ...run, status: "running", cancelRequested: true } });
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).run.cancelRequested, true);
});

test("managed publication exposes only a safe save receipt and a valid owner result ID", async () => {
  const resultId = `2026_11_30_01_02_03_${jobId}`;
  const path = `runs/${jobId}`;
  const read = () =>
    new Request(origin + "/cbt/managed-api/" + path, {
      headers: { "cf-connecting-ip": "192.0.2.45" },
    });
  const get = async (publication) => {
    const response = await relayManagedRun(read(), path, managed, signedSession, () =>
      Response.json({
        run: {
          ...run,
          status: "passed",
          publication: { ...publication, privatePath: "/srv/telescope/results" },
        },
      }),
    );
    assert.equal(response.status, 200);
    return (await response.json()).run.publication;
  };
  assert.deepEqual(await get({ status: "pending", resultId, isPublic: true }), {
    status: "pending",
  });
  assert.deepEqual(await get({ status: "saved", resultId }), { status: "saved", resultId });
  assert.deepEqual(await get({ status: "saved", resultId, isPublic: true }), {
    status: "saved",
    resultId,
    isPublic: true,
  });
  assert.deepEqual(await get({ status: "saved", resultId, isPublic: "true" }), {
    status: "saved",
    resultId,
  });
  assert.deepEqual(await get({ status: "saved", resultId: "../private", isPublic: true }), {
    status: "saved",
  });
  assert.equal(await get({ status: "unknown", resultId }), undefined);
});

test("group progress preserves independently published reports for signed-in owners", async () => {
  const path = `runs/${jobId}`;
  const resultId = `2026_11_30_01_02_03_${siblingId}`;
  const runs = [
    { ...run, runNumber: 1, status: "running" },
    {
      ...run,
      id: siblingId,
      runNumber: 2,
      status: "passed",
      publication: { status: "saved", resultId, privatePath: "/private" },
    },
  ];
  const relay = (group) =>
    relayManagedRun(
      new Request(`${origin}/cbt/managed-api/${path}`, {
        headers: { "cf-connecting-ip": "192.0.2.45" },
      }),
      path,
      managed,
      signedSession,
      () => Response.json({ run, runs: group }),
    );
  assert.deepEqual((await (await relay(runs)).json()).runs[1].publication, {
    status: "saved",
    resultId,
  });
  assert.equal((await relay([runs[1], runs[0]])).status, 503);
  assert.equal((await relay([runs[0], { ...runs[0], runNumber: 2 }])).status, 503);
});

test("bulk relay validates every configuration and keeps independent test identities", async () => {
  const batchId = "8e017a09-8da4-40ae-8442-65299d0b8440";
  const { requestId: _requestId, ...configuration } = draft;
  const payload = {
    requestId: batchId,
    tests: [
      { ...configuration, lighthouse: true },
      { ...configuration, url: "https://www.example.test/second" },
    ],
  };
  const request = (body) =>
    new Request(origin + "/cbt/managed-api/batches", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  let calls = 0;
  const upstream = async (url, init) => {
    calls++;
    assert.equal(url.href, apiOrigin + "/web/api/v1/cbt/batches");
    assert.deepEqual(JSON.parse(init.body), payload);
    return Response.json(
      {
        batchId,
        testIds: [jobId, siblingId],
        run: { ...run, id: batchId },
        runs: [
          { ...run, runNumber: 1 },
          { ...run, id: siblingId, runNumber: 2 },
        ],
        acceptedCharge: 3,
      },
      { status: 202 },
    );
  };
  const result = await relayManagedRun(
    request(payload),
    "batches",
    managed,
    signedSession,
    upstream,
  );
  assert.equal(result.status, 202);
  const response = await result.json();
  assert.equal(response.batchId, batchId);
  assert.deepEqual(response.testIds, [jobId, siblingId]);
  assert.equal(response.runs.length, 2);
  assert.equal(response.acceptedCharge, 3);
  const invalid = await relayManagedRun(
    request({ ...payload, tests: [configuration, { ...configuration, lighthouse: "true" }] }),
    "batches",
    managed,
    signedSession,
    upstream,
  );
  assert.equal(invalid.status, 400);
  assert.equal(calls, 1);
  const anonymous = await relayManagedRun(
    request(payload),
    "batches",
    managed,
    undefined,
    upstream,
  );
  assert.equal(anonymous.status, 401);
});
