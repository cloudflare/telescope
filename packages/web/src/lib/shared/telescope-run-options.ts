export const TELESCOPE_MAX_RUN_COUNT = 10;
export const TELESCOPE_MAX_SCRIPT_STEPS = 10;
export const TELESCOPE_MAX_STEP_VALUE_LENGTH = 512;
export const TELESCOPE_MAX_VIEWPORT_DIMENSION = 8192;
export const TELESCOPE_MAX_CPU_THROTTLE = 100;

const CPU_THROTTLE_BROWSERS: ReadonlySet<string> = new Set([
  "chromium",
  "chrome",
  "chrome-beta",
  "canary",
  "edge",
]);

export interface TelescopeCaptureSettings {
  width?: number;
  height?: number;
  cpuThrottle?: number;
}

export function supportsTelescopeCpuThrottle(browser: unknown): boolean {
  return typeof browser === "string" && CPU_THROTTLE_BROWSERS.has(browser);
}

function viewportDimension(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= TELESCOPE_MAX_VIEWPORT_DIMENSION
  );
}

export function parseTelescopeCaptureSettings(
  input: Record<string, unknown>,
  browser: unknown,
): TelescopeCaptureSettings | null {
  const { width, height, cpuThrottle } = input;
  const settings: TelescopeCaptureSettings = {};
  if (width !== undefined || height !== undefined) {
    if (width !== undefined && !viewportDimension(width)) return null;
    if (height !== undefined && !viewportDimension(height)) return null;
    if (width !== undefined) settings.width = width;
    if (height !== undefined) settings.height = height;
  }
  if (cpuThrottle !== undefined) {
    if (
      typeof cpuThrottle !== "number" ||
      !Number.isFinite(cpuThrottle) ||
      cpuThrottle < 1 ||
      cpuThrottle > TELESCOPE_MAX_CPU_THROTTLE
    )
      return null;
    if (cpuThrottle > 1) {
      if (browser !== undefined && !supportsTelescopeCpuThrottle(browser)) return null;
      settings.cpuThrottle = cpuThrottle;
    }
  }
  return settings;
}

export type TelescopeScriptStep =
  | { type: "navigate"; url: string }
  | { type: "click" | "wait"; selector: string };

export interface TelescopeViewOptions {
  lighthouse?: boolean;
  runCount?: number;
  repeatView?: boolean;
  scriptSteps?: readonly TelescopeScriptStep[];
}

/** The plan reserves the complete configured work before it queues any runs. */
export function telescopeRunCharge(options: TelescopeViewOptions) {
  const tests = options.runCount ?? 1;
  const repeatViews = options.repeatView ? tests : 0;
  const navigationsPerView =
    options.scriptSteps?.filter((step) => step.type === "navigate").length ?? 0;
  const navigations = (tests + repeatViews) * navigationsPerView;
  const audits = options.lighthouse ? 1 : 0;
  return {
    tests,
    repeatViews,
    navigations,
    ...(audits ? { audits } : {}),
    total: tests + repeatViews + navigations + audits,
  };
}

function stepText(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= TELESCOPE_MAX_STEP_VALUE_LENGTH &&
    !/[\u0000-\u001f\u007f]/u.test(value) &&
    value.trim().length > 0
  );
}

function navigationUrl(value: string): boolean {
  if (/[\s\\]/u.test(value)) return false;
  if (value.startsWith("/")) return !value.startsWith("//");
  if (/^%(?:URL|ORIGIN|[A-Za-z][A-Za-z0-9_]*)%(?:[/?#]|$)/.test(value)) return true;
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Restrict hosted journeys to explicit actions that can be counted before admission. */
export function parseTelescopeScriptSteps(
  value: unknown,
  normalizeNavigation?: (url: string) => string | null,
): TelescopeScriptStep[] | null {
  if (!Array.isArray(value) || value.length > TELESCOPE_MAX_SCRIPT_STEPS) return null;
  const steps: TelescopeScriptStep[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).length !== 2)
      return null;
    const { type, url, selector } = item as Record<string, unknown>;
    if (type === "navigate") {
      if (!stepText(url) || !navigationUrl(url)) return null;
      const destination = normalizeNavigation ? normalizeNavigation(url) : url;
      if (!stepText(destination) || !navigationUrl(destination)) return null;
      steps.push({ type, url: destination });
    } else if (type === "click" || type === "wait") {
      if (!stepText(selector) || selector.includes(">>")) return null;
      steps.push({ type, selector: selector.trim() });
    } else {
      return null;
    }
  }
  return steps;
}

export function formatTelescopeScriptText(
  steps: readonly { type: TelescopeScriptStep["type"]; value: string }[],
): string {
  return steps.map(({ type, value }) => `${type} ${value.trim()}`.trimEnd()).join("\n");
}

/** Compile the textarea's line commands to the same steps used by the guided editor. */
export function parseTelescopeScriptText(
  text: string,
): { steps: TelescopeScriptStep[]; error?: never } | { steps: null; error: string } {
  const steps: TelescopeScriptStep[] = [];
  for (const [index, rawLine] of text.split(/\r\n?|\n/u).entries()) {
    const line = rawLine.trim();
    if (!line) continue;
    if (steps.length >= TELESCOPE_MAX_SCRIPT_STEPS) {
      return { steps: null, error: `Use up to ${TELESCOPE_MAX_SCRIPT_STEPS} scripted steps.` };
    }
    const match = /^(navigate|click|wait)(?:[ \t]+(.+))?$/u.exec(line);
    const lineNumber = index + 1;
    if (!match)
      return { steps: null, error: `Line ${lineNumber} must start with navigate, click, or wait.` };
    const [, type, value = ""] = match;
    if (value.length > TELESCOPE_MAX_STEP_VALUE_LENGTH) {
      return {
        steps: null,
        error: `Use up to ${TELESCOPE_MAX_STEP_VALUE_LENGTH} characters for the value on line ${lineNumber}.`,
      };
    }
    const parsed = parseTelescopeScriptSteps([
      type === "navigate" ? { type, url: value } : { type, selector: value },
    ]);
    if (!parsed) {
      return {
        steps: null,
        error:
          type === "navigate"
            ? `Enter an HTTP(S) URL or a path starting with a single slash on line ${lineNumber}.`
            : `Enter a valid CSS selector on line ${lineNumber}.`,
      };
    }
    steps.push(parsed[0]);
  }
  return { steps };
}
