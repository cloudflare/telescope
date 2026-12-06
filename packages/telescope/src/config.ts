import type {
  LaunchOptions,
  CLIOptions,
  ConnectionType,
  BrowserName,
  CustomDeviceDescriptor,
  PlaywrightEngine,
} from './types.js';
import { parseUnknown } from './validation.js';
import { StringArraySchema } from './schemas.js';

import { DEFAULT_OPTIONS } from './defaultOptions.js';
import { devices } from 'playwright';

/**
 * Maps a Playwright engine name to the corresponding Telescope BrowserName.
 * Used to derive a default browser from a device's defaultBrowserType.
 */
const ENGINE_TO_BROWSER_NAME: Record<PlaywrightEngine, BrowserName> = {
  chromium: 'chrome',
  firefox: 'firefox',
  webkit: 'safari',
};

/**
 * Normalize CLI options into a typed LaunchOptions config.
 * Applies defaults and maps CLI field names to internal config fields.
 *
 * This function is not part of the public API -- only browserAgent() calls it,
 * and the programmatic API (launchTest, Telescope) takes LaunchOptions directly.
 * Since the only caller is the CLI path, inputs are already validated by
 * Commander's argParser callbacks before they reach here.
 *
 * The caller (browserAgent) is responsible for resolving the URL from either
 * the positional argument or the `--url` flag and must ensure `options.url` is
 * set before calling this function. We assert that contract here.
 *
 * @param options - CLI options (typed fields already validated by Commander)
 * @returns Normalized config object with correct types and defaults applied
 * @throws If `options.url` is not set (programmer error: caller broke contract)
 */
export function normalizeCLIConfig(options: CLIOptions): LaunchOptions {
  if (!options.url) {
    throw new Error('normalizeCLIConfig: url is required');
  }
  const config: LaunchOptions = {
    url: options.url,
    resultsDir: options.resultsDir ?? DEFAULT_OPTIONS.resultsDir,
    script: options.script,
    scriptTimeout: options.scriptTimeout,
    baseline: options.baseline ?? DEFAULT_OPTIONS.baseline,
    lighthouse: options.lighthouse,
    browser: options.browser as BrowserName | undefined,
    width: options.width,
    height: options.height,
    frameRate: options.frameRate ?? DEFAULT_OPTIONS.frameRate,
    timeout: options.timeout ?? DEFAULT_OPTIONS.timeout,
    blockDomains: options.blockDomains || DEFAULT_OPTIONS.blockDomains,
    block: options.block || DEFAULT_OPTIONS.block,
    disableJS: options.disableJS || DEFAULT_OPTIONS.disableJS,
    debug: options.debug || DEFAULT_OPTIONS.debug,
    html: options.html || DEFAULT_OPTIONS.html,
    openHtml: options.openHtml || DEFAULT_OPTIONS.openHtml,
    list: options.list || DEFAULT_OPTIONS.list,
    connectionType:
      (options.connectionType as ConnectionType) ||
      DEFAULT_OPTIONS.connectionType,
    auth: DEFAULT_OPTIONS.auth,
    zip: options.zip || DEFAULT_OPTIONS.zip,
    dry: options.dry || DEFAULT_OPTIONS.dry,
    delayUsing: DEFAULT_OPTIONS.delayUsing,
    userAgent: options.userAgent,
    agentExtra: options.agentExtra,
  };

  // Already-parsed JSON options: pass through directly
  if (options.cookies) {
    config.cookies = options.cookies;
  }

  if (options.headers) {
    config.headers = options.headers;
  }

  if (options.auth) {
    config.auth = options.auth;
  }

  if (options.delay) {
    config.delay = options.delay;
  }

  if (options.delayUsing) {
    config.delayUsing = options.delayUsing;
  }

  if (options.firefoxPrefs) {
    config.firefoxPrefs = options.firefoxPrefs;
  }

  if (options.overrideHost) {
    config.overrideHost = options.overrideHost;
  }

  // flags already parsed to string[] by argParser
  if (options.flags) {
    config.args = options.flags;
  }

  // cpuThrottle already parsed to number by argParser
  if (options.cpuThrottle) {
    config.cpuThrottle = options.cpuThrottle;
  }

  if (options.block) {
    try {
      config.block = parseJSONArrayOrCommaSeparatedStrings(
        '--block',
        options.block,
      );
    } catch (err) {
      throw new Error(
        `Problem parsing "--block" options - ${(err as Error).message}`,
        { cause: err },
      );
    }
  }

  if (options.blockDomains) {
    try {
      config.blockDomains = parseJSONArrayOrCommaSeparatedStrings(
        '--blockDomains',
        options.blockDomains,
      );
    } catch (err) {
      throw new Error(
        `Problem parsing "--blockDomains" options - ${(err as Error).message}`,
        { cause: err },
      );
    }
  }

  // Validate uploadUrl if provided
  if (options.uploadUrl) {
    try {
      new URL(options.uploadUrl);
    } catch (err) {
      throw new Error(`--uploadUrl must be a valid URL`, { cause: err });
    }
    config.uploadUrl = options.uploadUrl;
  }
  // Handle device emulation
  // the 'device' in options is the name of the device to emulate provided by the user
  if (options.device) {
    config.deviceName = options.device;
    const playwrightDevice = devices[options.device as keyof typeof devices];
    if (!playwrightDevice) {
      throw new Error(
        `Device "${options.device}" not found in Playwright device list`,
      );
    }
    // the 'device' in config is the playwright object with device metadata
    config.device = playwrightDevice as CustomDeviceDescriptor;
  }

  // resolve browser: device default first, explicit -b overrides, then fallback
  if (config.device) {
    config.browser = ENGINE_TO_BROWSER_NAME[config.device.defaultBrowserType];
  }

  if (options.browser) {
    config.browser = options.browser as BrowserName;
  }

  config.browser = config.browser ?? DEFAULT_OPTIONS.browser;

  return config;
}

/**
 * Parse the command line parameters options whether they be a JSON array or
 * comma separated strings.
 *
 * @param flagName - The CLI flag name (for error messages)
 * @param choices - List of options to a command line parameter
 * @returns The parsed list of options
 */
function parseJSONArrayOrCommaSeparatedStrings(
  flagName: string,
  choices: string[],
): string[] {
  const chosen: string[] = [];

  choices.forEach(opt_group => {
    if (opt_group.includes('[')) {
      // Looks like a JSON array
      const parsed: unknown = JSON.parse(opt_group);
      chosen.push(...parseUnknown(flagName, parsed, StringArraySchema));
    } else {
      opt_group.split(/,/).forEach(opt => {
        if (opt) {
          chosen.push(opt);
        }
      });
    }
  });

  return chosen;
}
