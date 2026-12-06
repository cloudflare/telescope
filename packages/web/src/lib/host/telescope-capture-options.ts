// Snapshot of the shared managed CBT contract; keep changes synchronized.
/** Versioned managed settings. Keep the agent and design-system contract snapshots in sync. */
export const TELESCOPE_OPTIONS_VERSION = 1;
export const TELESCOPE_CONNECTIONS = [
  "cable",
  "dsl",
  "4g",
  "3g",
  "3gfast",
  "3gslow",
  "2g",
  "fios",
] as const;
export interface TelescopeDeviceProfile {
  name: string;
  browser: "chrome" | "firefox" | "safari";
  width: number;
  height: number;
  isMobile?: boolean;
}
export interface TelescopeParameter {
  type: "string" | "number" | "boolean";
  value: string | number | boolean;
  secret?: boolean;
}
export interface TelescopeCustomMetric {
  id: string;
  name: string;
  revision: number;
  type: "number" | "boolean" | "string" | "json";
  unit?: string;
  kind: "javascript" | "user-timing" | "page-value";
  source: string;
  scope: "view" | "step";
}
export interface TelescopeCaptureOptions {
  device?: string;
  headers?: Record<string, string>;
  cookies?: Record<string, unknown>[];
  flags?: string[];
  blockDomains?: string[];
  block?: string[];
  delay?: Record<string, number>;
  delayUsing?: "continue" | "fulfill";
  firefoxPrefs?: Record<string, string | number | boolean>;
  connectionType?: (typeof TELESCOPE_CONNECTIONS)[number];
  frameRate?: number;
  disableJS?: boolean;
  debug?: boolean;
  auth?: { username: string; password: string; origin?: string };
  overrideHost?: Record<string, string>;
  userAgent?: string;
  agentExtra?: string;
  parameters?: Record<string, TelescopeParameter>;
  customMetrics?: TelescopeCustomMetric[];
}
export const TELESCOPE_CAPTURE_OPTION_KEYS = [
  "device",
  "headers",
  "cookies",
  "flags",
  "blockDomains",
  "block",
  "delay",
  "delayUsing",
  "firefoxPrefs",
  "connectionType",
  "frameRate",
  "disableJS",
  "debug",
  "auth",
  "overrideHost",
  "userAgent",
  "agentExtra",
  "parameters",
  "customMetrics",
] as const;
export class TelescopeOptionsError extends Error {}
const CHROMIUM = new Set(["chrome", "chrome-beta", "chromium", "canary", "edge"]);
const FLAGS = new Set([
  "disable-extensions",
  "disable-background-networking",
  "disable-renderer-backgrounding",
  "disable-background-timer-throttling",
  "disable-backgrounding-occluded-windows",
  "hide-scrollbars",
  "force-prefers-reduced-motion",
  "force-color-profile",
  "lang",
]);
const PREFS = new Set([
  "network.trr.mode",
  "privacy.trackingprotection.enabled",
  "privacy.trackingprotection.pbmode.enabled",
  "browser.cache.disk.enable",
  "browser.cache.memory.enable",
  "intl.accept_languages",
  "layout.css.prefers-color-scheme.content-override",
]);
const RESERVED = new Set([
  "URL",
  "HOST",
  "ORIGIN",
  "TEST_ID",
  "TESTID",
  "RUN",
  "CACHED",
  "VERSION",
]);
const NATIVE_METRICS = new Set([
  "lcp",
  "cls",
  "inp",
  "fcp",
  "ttfb",
  "tbt",
  "speedindex",
  "loadtime",
]);
const ownRecord = (value: unknown): value is Record<string, unknown> =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).every((key) => !["__proto__", "prototype", "constructor"].includes(key));
function fail(message: string): never {
  throw new TelescopeOptionsError(message);
}
function text(value: unknown, label: string, max = 2048, empty = false): string {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (!empty && !value.trim()) ||
    [...value].some((character) => character < " " || character === "\x7f")
  )
    return fail(`${label} must be text of at most ${max} characters without control characters.`);
  return value;
}
function object(value: unknown, label: string, max = 50): Record<string, unknown> {
  if (!ownRecord(value) || Object.keys(value).length > max)
    return fail(`${label} must be an object with at most ${max} entries.`);
  return value;
}
function list(value: unknown, label: string, max = 100, length = 2048): string[] {
  if (!Array.isArray(value) || value.length > max)
    return fail(`${label} must contain at most ${max} entries.`);
  return [...new Set(value.map((item) => text(item, label, length)))];
}
const hostname = (value: string) =>
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(value) &&
  !/\.(?:local|localhost|internal|test|invalid|example|onion|home\.arpa)$/i.test(value);

/** Validate on every trust boundary; no process controls or custom upload destinations. */
export function parseTelescopeCaptureOptions(
  input: Record<string, unknown>,
  browser?: string,
  target?: string,
): TelescopeCaptureOptions {
  const result: TelescopeCaptureOptions = {};
  for (const key of TELESCOPE_CAPTURE_OPTION_KEYS) {
    const value = input[key];
    if (value === undefined || value === null) continue;
    if (key === "device") result.device = text(value, "Device", 200);
    else if (key === "headers") {
      const entries = object(value, "Headers");
      const headers: Record<string, string> = {};
      for (const [name, item] of Object.entries(entries)) {
        if (
          !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/.test(name) ||
          /^(?:host|connection|content-length|transfer-encoding|upgrade|proxy-.*|x-corridora-.*|x-telescope-.*)$/i.test(
            name,
          )
        )
          fail("This request header is unavailable on managed agents.");
        if (Object.keys(headers).some((existing) => existing.toLowerCase() === name.toLowerCase()))
          fail("Header names must be unique.");
        headers[name] = text(item, "Header value", 8192, true);
      }
      if (Object.keys(headers).length) result.headers = headers;
    } else if (key === "cookies") {
      const entries = Array.isArray(value) ? value : [value];
      if (entries.length > 50) fail("Use at most 50 cookies.");
      result.cookies = entries.map((item) => {
        const cookie = object(item, "Cookie", 10);
        if (
          Object.keys(cookie).some(
            (name) =>
              ![
                "name",
                "value",
                "url",
                "domain",
                "path",
                "expires",
                "httpOnly",
                "secure",
                "sameSite",
              ].includes(name),
          )
        )
          fail("Cookie contains unsupported attributes.");
        text(cookie.name, "Cookie name", 256);
        text(cookie.value, "Cookie value", 8192, true);
        if (cookie.url !== undefined) {
          let url: URL;
          try {
            url = new URL(text(cookie.url, "Cookie URL"));
          } catch {
            return fail("Use an HTTP(S) cookie URL.");
          }
          if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
            fail("Use an HTTP(S) cookie URL without credentials.");
        }
        if (
          cookie.domain !== undefined &&
          !hostname(text(cookie.domain, "Cookie domain", 254).replace(/^\./, ""))
        )
          fail("Use a public cookie domain.");
        if (cookie.url !== undefined && cookie.domain !== undefined)
          fail("Use a cookie URL or domain, not both.");
        if (cookie.path !== undefined && !text(cookie.path, "Cookie path").startsWith("/"))
          fail("Cookie paths must start with /.");
        if (cookie.domain && !cookie.path) cookie.path = "/";
        if (
          cookie.expires !== undefined &&
          (typeof cookie.expires !== "number" ||
            !Number.isFinite(cookie.expires) ||
            cookie.expires < -1)
        )
          fail("Cookie expiry must be an epoch timestamp.");
        for (const flag of ["httpOnly", "secure"])
          if (cookie[flag] !== undefined && typeof cookie[flag] !== "boolean")
            fail("Cookie flags must be booleans.");
        if (
          cookie.sameSite !== undefined &&
          !["Strict", "Lax", "None"].includes(String(cookie.sameSite))
        )
          fail("Cookie SameSite must be Strict, Lax or None.");
        return { ...cookie };
      });
      if (!result.cookies.length) delete result.cookies;
    } else if (key === "flags") {
      const flags = list(value, "Chromium flags", 20, 256);
      for (const flag of flags) {
        const match = /^--([a-z-]+)(?:=([a-zA-Z0-9_.-]{1,100}))?$/.exec(flag);
        if (!match || !FLAGS.has(match[1]))
          fail(
            "Use supported managed Chromium flags; process, sandbox and proxy overrides are unavailable.",
          );
        if (
          match[1] === "force-color-profile" &&
          !["srgb", "display-p3", "color-spin-gamma24"].includes(match[2] ?? "")
        )
          fail("Choose a supported color profile.");
      }
      if (flags.length) result.flags = flags;
    } else if (key === "blockDomains") {
      const domains = list(value, "Blocked domains", 100, 253).map((domain) =>
        domain.toLowerCase(),
      );
      if (domains.some((domain) => !hostname(domain)))
        fail("Blocked domains must be public hostnames without paths.");
      if (domains.length) result.blockDomains = domains;
    } else if (key === "block") {
      const blocks = list(value, "Blocked URL substrings");
      if (blocks.length) result.block = blocks;
    } else if (key === "delay") {
      const delays: Record<string, number> = {};
      for (const [pattern, milliseconds] of Object.entries(object(value, "Response delays", 25))) {
        text(pattern, "Delay pattern", 256);
        // A bounded regex subset: no groups, braces, backreferences or lookarounds.
        if (
          /[(){}]|\\[1-9]|(?:[*+?]){2}/.test(pattern) ||
          (pattern.match(/(?<!\\)[*+?]/g)?.length ?? 0) > 1
        )
          fail(
            "Delay patterns support at most one quantifier and cannot contain groups, counted repetition or backreferences.",
          );
        try {
          new RegExp(pattern);
        } catch {
          fail("Enter a valid response-delay pattern.");
        }
        if (
          typeof milliseconds !== "number" ||
          !Number.isInteger(milliseconds) ||
          milliseconds < 0 ||
          milliseconds > 30_000
        )
          fail("Response delays must be whole milliseconds from 0 to 30000.");
        delays[pattern] = milliseconds;
      }
      if (Object.keys(delays).length) result.delay = delays;
    } else if (key === "delayUsing") {
      if (value !== "continue" && value !== "fulfill")
        fail("Delay method must be continue or fulfill.");
      if (value !== "continue") result.delayUsing = value;
    } else if (key === "firefoxPrefs") {
      const prefs: Record<string, string | number | boolean> = {};
      for (const [name, item] of Object.entries(object(value, "Firefox preferences", 20))) {
        if (
          !PREFS.has(name) ||
          !["string", "number", "boolean"].includes(typeof item) ||
          (typeof item === "number" && !Number.isFinite(item))
        )
          fail("Use supported primitive Firefox preferences.");
        if (typeof item === "string") text(item, "Firefox preference", 256);
        if (name === "network.trr.mode" && ![0, 2, 3, 5].includes(item as number))
          fail("Unsupported Firefox TRR mode.");
        prefs[name] = item as string | number | boolean;
      }
      if (Object.keys(prefs).length) result.firefoxPrefs = prefs;
    } else if (key === "connectionType") {
      if (value === false) continue;
      if (!TELESCOPE_CONNECTIONS.includes(value as (typeof TELESCOPE_CONNECTIONS)[number]))
        fail("Choose a supported browser network profile.");
      result.connectionType = value as (typeof TELESCOPE_CONNECTIONS)[number];
    } else if (key === "frameRate") {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 60)
        fail("Filmstrip frame rate must be from 1 to 60 FPS.");
      if (value !== 1) result.frameRate = value;
    } else if (key === "debug" || key === "disableJS") {
      if (typeof value !== "boolean") fail(`${key} must be true or false.`);
      if (value) result[key] = true;
    } else if (key === "auth") {
      if (value === false) continue;
      const auth = object(value, "HTTP authentication", 3);
      if (Object.keys(auth).some((name) => !["username", "password", "origin"].includes(name)))
        fail("Unsupported HTTP authentication fields.");
      const username = text(auth.username, "HTTP username", 512, true);
      const password = text(auth.password, "HTTP password", 2048, true);
      let origin: string | undefined;
      if (auth.origin !== undefined) {
        try {
          const parsed = new URL(text(auth.origin, "HTTP authentication origin"));
          if (
            parsed.origin !== auth.origin ||
            !["https:", "http:"].includes(parsed.protocol) ||
            parsed.username ||
            parsed.password
          )
            fail("Use an HTTP(S) authentication origin.");
          origin = parsed.origin;
        } catch {
          fail("Use an HTTP(S) authentication origin.");
        }
      } else if (target) origin = new URL(target).origin;
      result.auth = { username, password, ...(origin ? { origin } : {}) };
    } else if (key === "overrideHost") {
      const hosts: Record<string, string> = {};
      for (const [from, to] of Object.entries(object(value, "Host overrides", 25))) {
        if (!hostname(from) || typeof to !== "string" || !hostname(to))
          fail("Host overrides require public DNS hostnames without ports or paths.");
        hosts[from.toLowerCase()] = to.toLowerCase();
      }
      if (Object.keys(hosts).length) result.overrideHost = hosts;
    } else if (key === "userAgent" || key === "agentExtra")
      result[key] = text(value, "User Agent", 2048);
    else if (key === "parameters") {
      const parameters: Record<string, TelescopeParameter> = {};
      for (const [name, raw] of Object.entries(object(value, "Script parameters", 25))) {
        if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name) || RESERVED.has(name.toUpperCase()))
          fail("Parameter names must be identifiers and cannot replace built-in variables.");
        const param = object(raw, "Parameter", 3);
        if (
          Object.keys(param).some((field) => !["type", "value", "secret"].includes(field)) ||
          !["string", "number", "boolean"].includes(String(param.type)) ||
          typeof param.value !== param.type
        )
          fail("Each parameter requires a matching string, number or boolean type and value.");
        if (typeof param.value === "string") text(param.value, "Parameter value", 1024, true);
        if (typeof param.value === "number" && !Number.isFinite(param.value))
          fail("Parameter numbers must be finite.");
        if (param.secret !== undefined && typeof param.secret !== "boolean")
          fail("Parameter secret must be a boolean.");
        parameters[name] = {
          type: param.type as TelescopeParameter["type"],
          value: param.value as TelescopeParameter["value"],
          ...(param.secret ? { secret: true } : {}),
        };
      }
      if (Object.keys(parameters).length) result.parameters = parameters;
    } else if (key === "customMetrics") {
      if (!Array.isArray(value) || value.length > 20) fail("Use at most 20 custom metrics.");
      const ids = new Set<string>();
      result.customMetrics = value.map((raw) => {
        const metric = object(raw, "Custom metric", 8);
        if (
          Object.keys(metric).some(
            (field) =>
              !["id", "name", "revision", "type", "unit", "kind", "source", "scope"].includes(
                field,
              ),
          )
        )
          fail("Unsupported custom metric fields.");
        const id = text(metric.id, "Metric ID", 64);
        if (
          !/^[A-Za-z][A-Za-z0-9_-]*$/.test(id) ||
          NATIVE_METRICS.has(id.toLowerCase()) ||
          ids.has(id)
        )
          fail("Custom metric IDs must be unique and cannot replace native metrics.");
        ids.add(id);
        const name = text(metric.name, "Metric name", 120);
        if (
          typeof metric.revision !== "number" ||
          !Number.isInteger(metric.revision) ||
          metric.revision < 1 ||
          metric.revision > 1_000_000
        )
          fail("Metric revision must be a positive integer.");
        if (!["number", "boolean", "string", "json"].includes(String(metric.type)))
          fail("Choose a custom metric value type.");
        if (!["javascript", "user-timing", "page-value"].includes(String(metric.kind)))
          fail("Choose a custom metric collection method.");
        if (metric.scope !== "view" && metric.scope !== "step")
          fail("Choose view or step metric scope.");
        if (
          typeof metric.source !== "string" ||
          !metric.source.trim() ||
          new TextEncoder().encode(metric.source).length > 8192
        )
          fail("Metric source must contain at most 8192 UTF-8 bytes.");
        if (metric.kind !== "javascript")
          text(metric.source, "Metric property or timing name", 256);
        return {
          id,
          name,
          revision: metric.revision,
          type: metric.type as TelescopeCustomMetric["type"],
          kind: metric.kind as TelescopeCustomMetric["kind"],
          source: metric.source,
          scope: metric.scope,
          ...(metric.unit === undefined || metric.unit === ""
            ? {}
            : { unit: text(metric.unit, "Metric unit", 32) }),
        };
      });
      if (!result.customMetrics.length) delete result.customMetrics;
    }
  }
  if (browser) {
    if ((result.flags?.length || result.connectionType) && !CHROMIUM.has(browser))
      fail("Chromium flags and network profiles require a Chromium-based browser.");
    if (result.firefoxPrefs && browser !== "firefox") fail("Firefox preferences require Firefox.");
  }
  if (result.disableJS && result.customMetrics?.length)
    fail("Custom page metrics require JavaScript.");
  if (new TextEncoder().encode(JSON.stringify(result)).length > 65_536) fail("Advanced settings exceed 64 KiB.");
  return result;
}

/** Stable comparison includes private settings but never returns them to an ordinary reader. */
export function telescopeOptionsIdentity(value: unknown): string {
  const sorted = (item: unknown): unknown =>
    Array.isArray(item)
      ? item.map(sorted)
      : ownRecord(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [key, sorted(item[key])]),
          )
        : item;
  return JSON.stringify(sorted(value ?? {}));
}

export interface TelescopeVariableContext {
  url: string;
  testId: string;
  run: number;
  cached: boolean;
  version: string;
}
/** Expand typed values, never script commands or metric JavaScript. %% escapes a literal %. */
export function expandTelescopeVariables(
  value: string,
  parameters: TelescopeCaptureOptions["parameters"],
  context: TelescopeVariableContext,
  userAgent = false,
): string {
  const url = new URL(context.url);
  const builtins: Record<string, string> = userAgent
    ? {
        TESTID: context.testId,
        RUN: String(context.run),
        CACHED: context.cached ? "1" : "0",
        VERSION: context.version,
      }
    : { URL: url.href, HOST: url.host, ORIGIN: url.origin, TEST_ID: context.testId };
  return value.replace(/%%|%([A-Za-z][A-Za-z0-9_]*)%/g, (match, name: string | undefined) => {
    if (match === "%%") return "%";
    if (name && Object.hasOwn(builtins, name)) return builtins[name];
    if (!userAgent && name && parameters && Object.hasOwn(parameters, name))
      return String(parameters[name].value);
    return fail(`Unknown ${userAgent ? "User Agent" : "script"} variable: ${name ?? ""}.`);
  });
}
