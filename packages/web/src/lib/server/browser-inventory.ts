const labels = {
  chromium: "Chromium",
  chrome: "Google Chrome",
  "chrome-beta": "Google Chrome Beta",
  canary: "Chrome Canary",
  edge: "Microsoft Edge",
  firefox: "Firefox",
  safari: "Safari (WebKit)",
} as const;

type LocalBrowser = keyof typeof labels;
export type BrowserEnvironment = {
  [key: string]: string | undefined;
  TELESCOPE_LOCAL_BROWSER?: string;
  TELESCOPE_LOCAL_BROWSERS?: string;
};

function isLocalBrowser(browser: unknown): browser is LocalBrowser {
  return typeof browser === "string" && Object.hasOwn(labels, browser);
}

export function localBrowserInventory(environment: BrowserEnvironment): {
  defaultBrowser: LocalBrowser | null;
  browsers: { value: LocalBrowser; label: string }[];
} {
  const preferred = environment.TELESCOPE_LOCAL_BROWSER?.trim() || "chrome";
  const configured = environment.TELESCOPE_LOCAL_BROWSERS?.trim();
  if (!configured) {
    const fallback = isLocalBrowser(preferred) ? preferred : "chrome";
    return { defaultBrowser: fallback, browsers: [{ value: fallback, label: labels[fallback] }] };
  }
  const values = configured.split(",").map((browser) => browser.trim());
  if (!values.every(isLocalBrowser) || new Set(values).size !== values.length) {
    return { defaultBrowser: null, browsers: [] };
  }
  const defaultBrowser =
    isLocalBrowser(preferred) && values.includes(preferred) ? preferred : values[0];
  return { defaultBrowser, browsers: values.map((value) => ({ value, label: labels[value] })) };
}
