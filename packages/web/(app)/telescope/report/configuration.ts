import type { ConfigJson } from './types.ts';

/** Describes the captured browser and test settings without exposing request credentials. */
export function configurationRows(config: ConfigJson): Array<{ label: string; value: string }> {
  const options = config.options ?? {};
  const browser = config.browserConfig ?? {};
  const settings: Array<{ label: string; value: string | null }> = [];
  const browserName = options.browser || browser.engine || null;
  const dimensions = browser.viewport;
  const headers = options.headers;
  const prefs = options.firefoxPrefs && Object.keys(options.firefoxPrefs).length
    ? options.firefoxPrefs : browser.firefoxUserPrefs;
  const args = options.args?.length ? options.args : browser.args;

  settings.push(
    { label: 'Browser', value: browserName ? `${browserName}${browser.channel ? ` (${browser.channel})` : ''}` : null },
    { label: 'Headless', value: typeof browser.headless === 'boolean' ? browser.headless ? 'Yes' : 'No' : null },
    { label: 'Viewport', value: dimensions?.width && dimensions?.height ? `${dimensions.width} × ${dimensions.height}` : null },
    { label: 'User Agent', value: options.userAgent || browser.userAgent || null },
    { label: 'Network Throttling', value: typeof options.connectionType === 'string' ? options.connectionType : options.connectionType === false ? 'None' : null },
    { label: 'CPU Throttling', value: typeof options.cpuThrottle === 'number' && options.cpuThrottle > 1 ? `${options.cpuThrottle}× slowdown` : null },
    { label: 'JavaScript', value: options.disableJS === true || browser.javaScriptEnabled === false ? 'Disabled' : options.disableJS === false || browser.javaScriptEnabled === true ? 'Enabled' : null },
    { label: 'Timeout', value: typeof options.timeout === 'number' ? `${options.timeout / 1000} s` : null },
    { label: 'Frame Rate', value: typeof options.frameRate === 'number' ? `${options.frameRate} fps` : null },
    { label: 'Delay Method', value: options.delayUsing || null },
    { label: 'Delays', value: options.delay && Object.keys(options.delay).length ? Object.entries(options.delay).map(([name, value]) => `${name}: ${value} ms`).join(', ') : null },
    { label: 'Blocked Domains', value: options.blockDomains?.length ? options.blockDomains.join(', ') : null },
    { label: 'Block Patterns', value: options.block?.length ? options.block.join(', ') : null },
    { label: 'Host Overrides', value: options.overrideHost && Object.keys(options.overrideHost).length ? Object.entries(options.overrideHost).map(([name, value]) => `${name} → ${value}`).join(', ') : null },
    { label: 'Custom Headers', value: headers && Object.keys(headers).length ? `${Object.keys(headers).length} header(s)` : null },
    { label: 'Firefox Prefs', value: prefs && Object.keys(prefs).length ? `${Object.keys(prefs).length} preference(s)` : null },
    { label: 'Browser Args', value: args?.length ? `${args.length} argument(s)` : null },
    { label: 'Ignored Default Args', value: browser.ignoreDefaultArgs?.length ? `${browser.ignoreDefaultArgs.length} ignored` : null },
    { label: 'Debug', value: options.debug ? 'Yes' : null },
    { label: 'HTML Output', value: options.html ? 'Yes' : null },
    { label: 'Open HTML', value: options.openHtml ? 'Yes' : null },
    { label: 'List Mode', value: options.list ? 'Yes' : null },
    { label: 'Dry Run', value: options.dry ? 'Yes' : null },
    { label: 'Agent Extra', value: options.agentExtra || null },
  );
  return settings.map(setting => ({ label: setting.label, value: setting.value ?? 'N/A' }));
}

/** Omits credential-bearing fields and browser arguments from the visible JSON view. */
export function sanitizedConfiguration(config: ConfigJson): Record<string, unknown> {
  const options: Record<string, unknown> = { ...config.options };
  const browserConfig: Record<string, unknown> = { ...config.browserConfig };
  for (const name of ['auth', 'cookies', 'headers', 'uploadUrl', 'zip', 'args', 'ignoreDefaultArgs', 'httpCredentials', 'env', 'command']) delete options[name];
  for (const name of ['httpCredentials', 'env', 'args', 'ignoreDefaultArgs']) delete browserConfig[name];
  return { ...config, options, browserConfig };
}

/** Reconstructs the captured command while redacting values that may contain secrets. */
export function capturedCommand(config: ConfigJson | null): string | null {
  const argv = commandArguments(config?.options?.command);
  if (!argv?.length) return null;
  const redacted = redactArguments(argv);
  // Telescope stores flags in options.command; some importers retain the executable too.
  const needsRunner = argv[0].startsWith('-') || /^https?:\/\//i.test(argv[0]);
  return (needsRunner ? ['npx', '.', ...redacted] : redacted).map(shellQuote).join(' ');
}

const SENSITIVE_FLAGS = new Set([
  'auth', 'headers', 'header', 'cookies', 'cookie', 'uploadurl', 'args', 'browserargs',
  'ignoredefaultargs', 'httpcredentials', 'env', 'environment', 'password', 'passwd',
  'username', 'token', 'apikey', 'authorization', 'proxycredentials',
]);

function flagName(value: string): string {
  return value.replace(/^-+/, '').replace(/[-_]/g, '').toLowerCase();
}

function commandArguments(value: unknown): string[] | null {
  if (typeof value === 'string') return splitCommand(value);
  if (!Array.isArray(value) || !value.length || !value.every(part => typeof part === 'string')) return null;
  // Accept a raw captured command string as well as the normal argv array.
  if (value.length === 1 && /\s/.test(value[0])) return splitCommand(value[0]);
  return [...value];
}

/** Tokenizes a saved shell string without evaluating shell syntax or substitutions. */
function splitCommand(value: string): string[] | null {
  const tokens: string[] = [];
  let token = '';
  let quote: 'single' | 'double' | null = null;
  let escaped = false;
  let started = false;
  for (const character of value) {
    if (escaped) {
      token += character;
      escaped = false;
      started = true;
    } else if (quote === 'single') {
      if (character === "'") quote = null; else token += character;
    } else if (character === '\\') {
      escaped = true;
      started = true;
    } else if (quote === 'double') {
      if (character === '"') quote = null; else token += character;
    } else if (character === "'" || character === '"') {
      quote = character === "'" ? 'single' : 'double';
      started = true;
    } else if (/\s/.test(character)) {
      if (started) tokens.push(token);
      token = '';
      started = false;
    } else {
      token += character;
      started = true;
    }
  }
  // A malformed command must not fall back to displaying potentially sensitive raw text.
  if (quote || escaped) return null;
  if (started) tokens.push(token);
  return tokens;
}

function redactArguments(argv: string[]): string[] {
  const output: string[] = [];
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    const equals = argument.indexOf('=');
    const flag = equals < 0 ? argument : argument.slice(0, equals);
    const short = /^-([hc])(.+)$/.exec(argument);
    const sensitive = /^-/.test(flag) && (SENSITIVE_FLAGS.has(flagName(flag)) || flag === '-h' || flag === '-c');
    if (sensitive || short) {
      if (equals >= 0) {
        const hidden = argument.slice(equals + 1);
        index = structuredValueEnd(argv, index, hidden);
        output.push(`${flag}=[redacted]`);
      } else if (short) {
        index = structuredValueEnd(argv, index, short[2]);
        output.push(`-${short[1]}[redacted]`);
      } else {
        output.push(argument, '[redacted]');
        if (index + 1 < argv.length) {
          index++;
          index = structuredValueEnd(argv, index, argv[index]);
        }
      }
    } else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(argument)) {
      // An imported shell command may prefix its executable with environment assignments.
      output.push(`${argument.slice(0, argument.indexOf('='))}=[redacted]`);
    } else output.push(argument);
  }
  return output;
}

/** Consumes a structured secret even if an imported raw command split unquoted JSON. */
function structuredValueEnd(argv: string[], start: number, value: string): number {
  if (!/^[\s]*[\[{]/.test(value)) return start;
  let text = value;
  let end = start;
  while (structureBalance(text) > 0 && end + 1 < argv.length) text += ` ${argv[++end]}`;
  return end;
}

function structureBalance(value: string): number {
  let balance = 0;
  let quoted = false;
  let escaped = false;
  for (const character of value) {
    if (escaped) escaped = false;
    else if (quoted && character === '\\') escaped = true;
    else if (character === '"') quoted = !quoted;
    else if (!quoted && (character === '{' || character === '[')) balance++;
    else if (!quoted && (character === '}' || character === ']')) balance--;
  }
  return balance;
}

/** Quotes only argv values that need protection from the shell when copied. */
function shellQuote(value: string): string {
  const assignment = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(value);
  if (assignment) return `${assignment[1]}=${shellQuote(assignment[2])}`;
  return value && /^[A-Za-z0-9_@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}
