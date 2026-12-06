import { fetchLocalController, type ControllerOperation } from "./telemetry.ts";
import { localBrowserInventory, type BrowserEnvironment } from "./browser-inventory.ts";
import type { TelescopeDeviceProfile } from "../shared/telescope-capture-options.ts";

type ControllerEnvironment = BrowserEnvironment & {
  TELESCOPE_LOCAL_CONTROLLER_URL?: string;
  TELESCOPE_LOCAL_TOKEN?: string;
  TELESCOPE_LOCAL_PROFILE?: string;
  TELESCOPE_LOCAL_CENTRAL_URL?: string;
};

const RESPONSE_HEADERS = {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
const JOB_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const RESULT_ID =
  /^\d{4}_\d{2}_\d{2}_\d{2}_\d{2}_\d{2}_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const JOB_OPTIONS = new Set([
  "url",
  "browser",
  "device",
  "deviceName",
  "width",
  "height",
  "timeout",
  "scriptTimeout",
  "frameRate",
  "connectionType",
  "cpuThrottle",
  "headers",
  "cookies",
  "auth",
  "firefoxPrefs",
  "overrideHost",
  "delay",
  "delayUsing",
  "block",
  "blockDomains",
  "args",
  "disableJS",
  "baseline",
  "userAgent",
  "agentExtra",
]);
const RUN_LOCATION_OPTIONS = new Set(["url", "browser", "timeout"]);
const DEFAULT_CENTRAL_URL = new URL("https://app.corridora.ai/cbt/results");

function failure(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...RESPONSE_HEADERS, "content-type": "application/json" },
  });
}

/** A configured server-local controller opts this instance into real capture mode. */
export function localControllerEnabled(environment: ControllerEnvironment): boolean {
  return Boolean(
    environment.TELESCOPE_LOCAL_CONTROLLER_URL?.trim() && environment.TELESCOPE_LOCAL_TOKEN?.trim(),
  );
}

export function runLocationEnabled(environment: ControllerEnvironment): boolean {
  return environment.TELESCOPE_LOCAL_PROFILE === "run-location";
}

export function runLocationCentralHref(environment: ControllerEnvironment): string {
  try {
    const url = new URL(environment.TELESCOPE_LOCAL_CENTRAL_URL ?? DEFAULT_CENTRAL_URL);
    if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash) {
      if (url.origin === DEFAULT_CENTRAL_URL.origin && /^\/rum\/cbt\/?$/.test(url.pathname))
        return DEFAULT_CENTRAL_URL.href;
      return url.href;
    }
  } catch {
    /* Use the canonical standalone result library. */
  }
  return DEFAULT_CENTRAL_URL.href;
}

export function runLocationPage(path: string): boolean {
  return (
    path === "/cbt/run" ||
    (path.startsWith("/cbt/runs/") && JOB_ID.test(path.slice("/cbt/runs/".length)))
  );
}

function controllerConfig(environment: ControllerEnvironment): { base: URL; token: string } | null {
  if (!localControllerEnabled(environment)) return null;
  const base = new URL(environment.TELESCOPE_LOCAL_CONTROLLER_URL!.trim());
  if (
    !["http:", "https:"].includes(base.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash
  ) {
    throw new Error("The local controller must use a loopback HTTP origin");
  }
  const token = environment.TELESCOPE_LOCAL_TOKEN!.trim();
  if (!/^[a-z0-9_-]{24,256}$/i.test(token)) throw new Error("Invalid local controller token");
  return { base, token };
}

/** Read-only public capability metadata; credentials and machine details stay server-side. */
export async function managedAgentMetadata(
  environment: ControllerEnvironment,
  perform: typeof fetch = fetch,
): Promise<{
  agentVersion?: string;
  optionsVersion: number;
  devices: TelescopeDeviceProfile[];
}> {
  const unavailable = { optionsVersion: 0, devices: [] };
  try {
    const config = controllerConfig(environment);
    if (!config) return unavailable;
    const response = await perform(new URL("/health", config.base), {
      headers: { "X-Telescope-Token": config.token },
      signal: AbortSignal.timeout(2000),
      redirect: "error",
    });
    if (!response.ok || !response.body) return unavailable;
    const reader = response.body.getReader();
    let text = "";
    let length = 0;
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 65_536) {
          await reader.cancel();
          return unavailable;
        }
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
    const data = JSON.parse(text + decoder.decode()) as Record<string, unknown>;
    const devices = Array.isArray(data.devices)
      ? data.devices
          .filter(
            (item): item is TelescopeDeviceProfile =>
              !!item &&
              typeof item === "object" &&
              typeof item.name === "string" &&
              item.name.length <= 200 &&
              ["chrome", "firefox", "safari"].includes(item.browser) &&
              Number.isInteger(item.width) &&
              item.width > 0 &&
              item.width <= 8192 &&
              Number.isInteger(item.height) &&
              item.height > 0 &&
              item.height <= 8192,
          )
          .slice(0, 500)
          .map((item) => ({
            name: item.name,
            browser: item.browser,
            width: item.width,
            height: item.height,
            ...(typeof item.isMobile === "boolean" ? { isMobile: item.isMobile } : {}),
          }))
      : [];
    return {
      optionsVersion: data.optionsVersion === 1 ? 1 : 0,
      ...(typeof data.agentVersion === "string" && /^[a-zA-Z0-9.+_-]{1,80}$/.test(data.agentVersion)
        ? { agentVersion: data.agentVersion }
        : {}),
      devices,
    };
  } catch {
    return unavailable;
  }
}

function allowedRoute(
  path: string,
  method: string,
  runLocation: boolean,
): {
  artifact: boolean;
  result: boolean;
  operation: ControllerOperation;
} | null {
  if (path.length > 1024 || /[\\%\u0000-\u0020\u007f]/.test(path)) return null;
  const [resource, id, action, ...rest] = path.split("/");
  if (resource === "jobs") {
    if (
      !id &&
      !action &&
      !rest.length &&
      (method === "POST" || (!runLocation && method === "GET"))
    ) {
      return {
        artifact: false,
        result: false,
        operation: method === "POST" ? "job.submit" : "job.list",
      };
    }
    if (
      id &&
      JOB_ID.test(id) &&
      !rest.length &&
      ((!action && method === "GET") || (action === "cancel" && method === "POST"))
    ) {
      return { artifact: false, result: false, operation: action ? "job.cancel" : "job.read" };
    }
  }
  if (runLocation) return null;
  if (resource === "results") {
    if (!id && !action && !rest.length && method === "GET")
      return { artifact: false, result: false, operation: "result.list" };
    if (id && RESULT_ID.test(id) && !rest.length && method === "GET") {
      if (!action) return { artifact: false, result: true, operation: "result.read" };
      if (action === "export") return { artifact: true, result: false, operation: "result.export" };
    }
  }
  if (
    resource === "artifacts" &&
    id &&
    RESULT_ID.test(id) &&
    action &&
    ["GET", "HEAD"].includes(method)
  ) {
    const parts = [action, ...rest];
    if (
      parts.every(
        (part) =>
          /^[a-z0-9_@.-]+$/i.test(part) && ![".", ".."].includes(part) && !part.startsWith("."),
      )
    ) {
      return { artifact: true, result: false, operation: "artifact.read" };
    }
  }
  return null;
}

async function jobBody(
  request: Request,
  environment: ControllerEnvironment,
): Promise<string | Response> {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") ?? "")) {
    return failure(415, "Tests require a JSON request.");
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader)
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 65_536) {
        await reader.cancel();
        return failure(413, "Test options are too large.");
      }
      chunks.push(part.value);
    }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return failure(400, "Invalid test options.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return failure(400, "Invalid test options.");
  const record = body as Record<string, unknown>;
  if (
    Object.keys(record).some(
      (key) => !["options", "requestId", "name", "description"].includes(key),
    ) ||
    !record.options ||
    typeof record.options !== "object" ||
    Array.isArray(record.options)
  )
    return failure(400, "Invalid test options.");
  const options = record.options as Record<string, unknown>;
  const runLocation = runLocationEnabled(environment);
  const allowedOptions = runLocation ? RUN_LOCATION_OPTIONS : JOB_OPTIONS;
  if (Object.keys(options).some((key) => !allowedOptions.has(key)))
    return failure(400, "Output, upload, and execution settings are managed by this server.");
  if (runLocation) {
    const { browsers } = localBrowserInventory(environment);
    if (!browsers.length)
      return failure(503, "The browser inventory is unavailable at this location.");
    if (!browsers.some((browser) => browser.value === options.browser)) {
      return failure(400, "Choose a browser installed at this location.");
    }
    if (
      typeof options.timeout !== "number" ||
      !Number.isInteger(options.timeout) ||
      options.timeout < 1000 ||
      options.timeout > 600_000
    ) {
      return failure(400, "Choose a test timeout from 1 to 600 seconds.");
    }
    try {
      if (typeof options.url !== "string" || /[\u0000-\u0020\u007f]/.test(options.url))
        throw new Error("Invalid URL");
      const url = new URL(options.url);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
        throw new Error("Invalid URL");
    } catch {
      return failure(400, "Enter an HTTP(S) URL without credentials.");
    }
  }
  return JSON.stringify(record);
}

/** Authenticated, fixed-path access to this host's capture queue and result library. */
export async function proxyLocalController(
  request: Request,
  path: string,
  environment: ControllerEnvironment,
  authenticated: boolean,
  perform: typeof fetch = fetch,
): Promise<Response> {
  if (!authenticated)
    return failure(401, "Log in with your Corridora account to use this workspace.");
  const method = request.method;
  const route = allowedRoute(path, method, runLocationEnabled(environment));
  if (!route) return failure(404, "Local operation not found.");
  const source = new URL(request.url);
  if (method === "POST" && request.headers.get("origin") !== source.origin)
    return failure(403, "A same-origin request is required.");
  if ([...source.searchParams.keys()].some((key) => !route.result || key !== "step"))
    return failure(400, "Unsupported local query.");
  const step = source.searchParams.get("step");
  if (step && !/^\d{4}$/.test(step)) return failure(400, "Invalid capture step.");
  let config: ReturnType<typeof controllerConfig>;
  try {
    config = controllerConfig(environment);
  } catch {
    return failure(503, "The server-local capture service is not configured correctly.");
  }
  if (!config) return failure(503, "Server-local captures are not enabled on this instance.");
  const target = new URL(`/api/local/${path}`, config.base);
  if (step) target.searchParams.set("step", step);
  const headers = new Headers({
    accept: route.artifact ? "*/*" : "application/json",
    origin: config.base.origin,
    authorization: `Bearer ${config.token}`,
  });
  const range = request.headers.get("range");
  if (route.artifact && range) {
    if (!/^bytes=\d+-\d*$/.test(range)) return failure(416, "Unsupported media range.");
    headers.set("range", range);
  }
  let body: string | undefined;
  if (method === "POST" && path === "jobs") {
    const parsed = await jobBody(request, environment);
    if (parsed instanceof Response) return parsed;
    body = parsed;
    headers.set("content-type", "application/json");
  }
  try {
    const upstream = await fetchLocalController(
      perform,
      target,
      {
        method,
        headers,
        body,
        credentials: "omit",
        redirect: "manual",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
      },
      route.operation,
    );
    if (upstream.status >= 300 && upstream.status < 400)
      return failure(502, "The server-local capture service returned an unexpected redirect.");
    if (!route.artifact && !upstream.headers.get("content-type")?.includes("application/json")) {
      return failure(502, "The server-local capture service returned an invalid response.");
    }
    const output = new Headers(RESPONSE_HEADERS);
    for (const key of ["content-type", "content-disposition", "content-range", "accept-ranges"]) {
      const value = upstream.headers.get(key);
      if (value) output.set(key, value);
    }
    if (route.artifact) output.set("content-security-policy", "default-src 'none'; sandbox");
    return new Response(upstream.body, { status: upstream.status, headers: output });
  } catch {
    return failure(503, "The server-local capture service is unavailable.");
  }
}
