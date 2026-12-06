import assert from "node:assert/strict";
import { test } from "node:test";
import {
  localControllerEnabled,
  proxyLocalController,
  runLocationCentralHref,
} from "../src/lib/server/local-controller.ts";
import { localBrowserInventory } from "../src/lib/server/browser-inventory.ts";

const source = "https://telescope.example.com";
const token = "private-local-token-with-32-characters";
const environment = {
  TELESCOPE_LOCAL_CONTROLLER_URL: "http://127.0.0.1:4321",
  TELESCOPE_LOCAL_TOKEN: token,
};
const jobId = "12345678-1234-1234-1234-123456789abc";
const resultId = `2026_11_24_12_30_00_${jobId}`;
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const request = (path, method = "GET", body, extraHeaders = {}) =>
  new Request(`${source}/cbt/local-api/${path}`, {
    method,
    headers: { origin: source, "content-type": "application/json", ...extraHeaders },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

test("local mode requires both explicit server settings", () => {
  assert.equal(localControllerEnabled({}), false);
  assert.equal(
    localControllerEnabled({
      TELESCOPE_LOCAL_CONTROLLER_URL: environment.TELESCOPE_LOCAL_CONTROLLER_URL,
    }),
    false,
  );
  assert.equal(localControllerEnabled(environment), true);
});

test("the browser inventory defaults to Chrome and accepts only unique supported IDs", () => {
  assert.deepEqual(localBrowserInventory({}), {
    defaultBrowser: "chrome",
    browsers: [{ value: "chrome", label: "Google Chrome" }],
  });
  assert.deepEqual(localBrowserInventory({ TELESCOPE_LOCAL_BROWSER: "firefox" }), {
    defaultBrowser: "firefox",
    browsers: [{ value: "firefox", label: "Firefox" }],
  });
  const configured = localBrowserInventory({
    TELESCOPE_LOCAL_BROWSER: "canary",
    TELESCOPE_LOCAL_BROWSERS: "safari, canary",
  });
  assert.equal(configured.defaultBrowser, "canary");
  assert.deepEqual(configured.browsers, [
    { value: "safari", label: "Safari (WebKit)" },
    { value: "canary", label: "Chrome Canary" },
  ]);
  assert.equal(
    localBrowserInventory({ TELESCOPE_LOCAL_BROWSERS: "firefox,safari" }).defaultBrowser,
    "firefox",
  );
  for (const invalid of ["chromium,opera", "chromium,chromium", "chromium,"]) {
    assert.deepEqual(localBrowserInventory({ TELESCOPE_LOCAL_BROWSERS: invalid }), {
      defaultBrowser: null,
      browsers: [],
    });
  }
});

test("operator runs forward only browsers installed at the location", async () => {
  const operator = {
    ...environment,
    TELESCOPE_LOCAL_PROFILE: "run-location",
    TELESCOPE_LOCAL_BROWSERS: "firefox,safari",
  };
  const submit = (browser) =>
    request("jobs", "POST", { options: { url: "https://example.com/", browser, timeout: 30_000 } });
  const never = () => assert.fail("An unavailable browser reached the controller");
  assert.equal(
    (await proxyLocalController(submit("chromium"), "jobs", operator, true, never)).status,
    400,
  );
  const accepted = await proxyLocalController(
    submit("safari"),
    "jobs",
    operator,
    true,
    async (_url, init) => {
      assert.equal(JSON.parse(init.body).options.browser, "safari");
      return json({ job: { id: jobId, status: "queued" } }, 202);
    },
  );
  assert.equal(accepted.status, 202);
});

test("run location results use the standalone library and preserve custom configurations", () => {
  const canonical = "https://app.corridora.ai/cbt/results";
  assert.equal(runLocationCentralHref({}), canonical);
  for (const previous of [
    "https://app.corridora.ai/rum/cbt",
    "https://app.corridora.ai/rum/cbt/",
  ]) {
    assert.equal(runLocationCentralHref({ TELESCOPE_LOCAL_CENTRAL_URL: previous }), canonical);
  }
  const custom = "https://app.example.com/rum/cbt";
  assert.equal(runLocationCentralHref({ TELESCOPE_LOCAL_CENTRAL_URL: custom }), custom);
  assert.equal(
    runLocationCentralHref({ TELESCOPE_LOCAL_CENTRAL_URL: "http://app.example.com/results" }),
    canonical,
  );
});

test("all result and run APIs require a validated Corridora session", async () => {
  for (const path of [
    "jobs",
    `jobs/${jobId}`,
    "results",
    `results/${resultId}`,
    `artifacts/${resultId}/screenshot.png`,
  ]) {
    const response = await proxyLocalController(request(path), path, environment, false, () => {
      throw new Error("Must not contact controller");
    });
    assert.equal(response.status, 401);
  }
});

test("run creation uses a fixed local endpoint and never forwards browser credentials", async () => {
  const input = {
    options: { url: "http://127.0.0.1:8080/", browser: "chromium", timeout: 30000 },
    name: "Demo",
  };
  let called = false;
  const response = await proxyLocalController(
    request("jobs", "POST", input, {
      cookie: "corridora_session=secret",
      authorization: "Bearer browser-token",
    }),
    "jobs",
    environment,
    true,
    async (url, init) => {
      called = true;
      assert.equal(url.href, "http://127.0.0.1:4321/api/local/jobs");
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(init.body), input);
      assert.equal(init.headers.get("authorization"), `Bearer ${token}`);
      assert.equal(init.headers.get("origin"), "http://127.0.0.1:4321");
      assert.equal(init.headers.has("cookie"), false);
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "manual");
      return json({ job: { id: jobId, status: "queued" } }, 202, {
        "set-cookie": `secret=${token}`,
      });
    },
  );
  assert.equal(called, true);
  assert.equal(response.status, 202);
  assert.equal(response.headers.has("set-cookie"), false);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await response.text()).includes(token), false);
});

test("output paths and uploads cannot be added to local test options", async () => {
  for (const key of ["uploadUrl", "resultsDir", "script", "scriptId", "headless", "command"]) {
    const response = await proxyLocalController(
      request("jobs", "POST", {
        options: { url: "https://example.com", [key]: "https://upload.example.com" },
      }),
      "jobs",
      environment,
      true,
      () => {
        throw new Error("Must not contact controller");
      },
    );
    assert.equal(response.status, 400, key);
  }
});

test("imports, forwarding, enrollment, deletion, and path escapes have no proxy route", async () => {
  for (const [path, method] of [
    ["session", "GET"],
    ["import", "POST"],
    ["forwarding/status", "GET"],
    ["agents", "POST"],
    [`results/${resultId}`, "DELETE"],
    [`artifacts/${resultId}/../config.json`, "GET"],
    [`artifacts/${resultId}/%2e%2e/config.json`, "GET"],
    [`artifacts/${resultId}/.telescope/token`, "GET"],
    ["https://external.example.com", "GET"],
  ]) {
    const response = await proxyLocalController(
      request(path, method),
      path,
      environment,
      true,
      () => {
        throw new Error("Must not contact controller");
      },
    );
    assert.equal(response.status, 404, `${method} ${path}`);
  }
});

test("mutations require the current origin and a bounded JSON body", async () => {
  const never = () => {
    throw new Error("Must not contact controller");
  };
  assert.equal(
    (
      await proxyLocalController(
        request(
          "jobs",
          "POST",
          { options: { url: "https://example.com" } },
          { origin: "https://external.example.com" },
        ),
        "jobs",
        environment,
        true,
        never,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await proxyLocalController(
        request("jobs", "POST", { options: { url: "x".repeat(70_000) } }),
        "jobs",
        environment,
        true,
        never,
      )
    ).status,
    413,
  );
  assert.equal(
    (
      await proxyLocalController(
        request(
          "jobs",
          "POST",
          { options: { url: "https://example.com" } },
          { "content-type": "text/plain" },
        ),
        "jobs",
        environment,
        true,
        never,
      )
    ).status,
    415,
  );
});

test("the controller address must stay on this server and cannot redirect elsewhere", async () => {
  const never = () => {
    throw new Error("Must not contact controller");
  };
  for (const address of [
    "https://results.example.com",
    "file:///tmp/results",
    "http://user:password@localhost:4321",
    "http://127.0.0.1:4321/other",
  ]) {
    assert.equal(
      (
        await proxyLocalController(
          request("results"),
          "results",
          { ...environment, TELESCOPE_LOCAL_CONTROLLER_URL: address },
          true,
          never,
        )
      ).status,
      503,
    );
  }
  const redirected = await proxyLocalController(
    request("results"),
    "results",
    environment,
    true,
    async () =>
      new Response(null, { status: 302, headers: { location: "https://external.example.com" } }),
  );
  assert.equal(redirected.status, 502);
  assert.equal(redirected.headers.has("location"), false);
});

test("result and media requests retain their explicit capture scope and range", async () => {
  const resultPath = `results/${resultId}`;
  const result = await proxyLocalController(
    request(`${resultPath}?step=0002`),
    resultPath,
    environment,
    true,
    async (url) => {
      assert.equal(url.href, `http://127.0.0.1:4321/api/local/${resultPath}?step=0002`);
      return json({
        summary: { testId: resultId },
        artifacts: [{ path: "steps/0002/video.webm", size: 10 }],
      });
    },
  );
  assert.equal(result.status, 200);
  const artifactPath = `artifacts/${resultId}/steps/0002/video.webm`;
  const media = await proxyLocalController(
    request(artifactPath, "GET", undefined, { range: "bytes=2-4" }),
    artifactPath,
    environment,
    true,
    async (url, init) => {
      assert.equal(url.pathname, `/api/local/${artifactPath}`);
      assert.equal(init.headers.get("range"), "bytes=2-4");
      return new Response("abc", {
        status: 206,
        headers: { "content-type": "video/webm", "content-range": "bytes 2-4/10" },
      });
    },
  );
  assert.equal(media.status, 206);
  assert.equal(media.headers.get("content-range"), "bytes 2-4/10");
  assert.equal(media.headers.get("content-security-policy"), "default-src 'none'; sandbox");
  assert.equal(await media.text(), "abc");
});

test("unavailable controllers and unexpected content produce safe service errors", async () => {
  const unavailable = await proxyLocalController(
    request("results"),
    "results",
    environment,
    true,
    async () => {
      throw new Error(`Network details with ${token}`);
    },
  );
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.text()).includes(token), false);
  const invalid = await proxyLocalController(
    request("results"),
    "results",
    environment,
    true,
    async () => new Response("<html>not JSON</html>"),
  );
  assert.equal(invalid.status, 502);
});
