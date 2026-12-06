import { analyticsConsent } from './browser-consent.ts';

export interface RumInstallConfig {
  scriptUrl: string;
  endpoint: string;
  serviceName: string;
  tracePropagationOrigins: string[];
}

type ConsentState = 'pending' | 'granted' | 'denied';
type ConsentSnapshot = { state: ConsentState; revision: number; expiresAt?: number | null };
type ConsentSource = {
  getSnapshot(): ConsentSnapshot;
  subscribe(callback: (snapshot: ConsentSnapshot) => void): () => void;
};
type RumApi = {
  consentVersion?: number;
  init?(config: {
    endpoint: string; ingestKey: string; serviceName: string; consent: 'pending';
    tracePropagationOrigins: string[];
  }): unknown;
  setConsent(state: ConsentState, options?: { isCurrent(): boolean; expiresAt?: number }): Promise<void>;
};
type RumWindow = Window & { CorridoraRum?: RumApi };
const connections = new WeakMap<RumWindow, object>();
const installedScripts = new WeakMap<RumWindow, { script: HTMLScriptElement; config: RumInstallConfig }>();

/** Only browser-safe, intentionally public RUM settings cross the layout boundary. */
export function rumInstallConfig(env: Record<string, string | undefined>): RumInstallConfig | null {
  if (env.OTEL_CLIENT_TRACING_ENABLED === '0' || env.OTEL_SDK_DISABLED === 'true') return null;
  const scriptUrl = env.RUM_SCRIPT_URL?.trim();
  const endpoint = (env.PUBLIC_INGEST_URL || env.OTEL_EXPORTER_OTLP_ENDPOINT)?.trim();
  const serviceName = env.RUM_APP_NAME?.trim();
  if (!scriptUrl || !endpoint || !serviceName) return null;
  try {
    const script = new URL(scriptUrl);
    const ingest = new URL(endpoint);
    const safeUrl = (url: URL) => !url.username && !url.password && !url.hash
      && (url.protocol === 'https:' || (url.protocol === 'http:'
        && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)));
    if (!safeUrl(script) || !safeUrl(ingest) || ingest.search
      || !script.pathname.endsWith('/corridora-rum.js')
      || [...script.searchParams].length !== 1 || !script.searchParams.get('ckid')?.trim()) return null;
    const origins = new Set<string>();
    for (const raw of env.RUM_TRACE_PROPAGATION_ORIGINS?.split(',') ?? []) {
      if (!raw.trim()) continue;
      const origin = new URL(raw.trim());
      if (origin.protocol !== 'https:' || origin.username || origin.password
        || origin.hostname.includes('*')) return null;
      origins.add(origin.origin);
    }
    return {
      scriptUrl: script.href,
      endpoint: ingest.href.replace(/\/+$/, ''),
      serviceName,
      tracePropagationOrigins: [...origins],
    };
  } catch {
    return null;
  }
}

/** Defer downloading RUM until grant and forward every later choice immediately. */
export function connectConsentRum(
  config: RumInstallConfig | null = null,
  options: { consent?: ConsentSource; window?: RumWindow; document?: Document; enabled?: boolean } = {},
): () => void {
  const host = options.window ?? (typeof window === 'undefined' ? undefined : window as RumWindow);
  const document = options.document ?? host?.document;
  if (!host || !document) return () => {};
  const consent = options.consent ?? analyticsConsent;
  const owner = {};
  connections.set(host, owner);
  let stopped = false;
  const inheritedScript = installedScripts.get(host);
  const installation = config ?? inheritedScript?.config;
  let needsInitialization = !!inheritedScript;
  let lastApplied: { api: RumApi; state: ConsentState; revision: number } | undefined;

  const sync = () => {
    const current = connections.get(host);
    // A later application mount owns this page's controller. An older pending
    // script must not override that mount's current choice after it loads.
    if (current && current !== owner) return;
    // A script may finish after withdrawal or an expired choice. Always read
    // the current validated record at the moment we touch its controller.
    const snapshot = consent.getSnapshot();
    let state = stopped || options.enabled === false ? 'denied' : snapshot.state;
    const api = host.CorridoraRum;
    if (api && typeof api.setConsent === 'function') {
      // Previous deployed agents do not enforce the host validity callback or
      // expiry at their transport boundary. They may be stopped, never granted.
      if (state === 'granted' && !(api.consentVersion && api.consentVersion >= 2)) state = 'pending';
      const isCurrent = () => {
        const current = consent.getSnapshot();
        return !stopped && options.enabled !== false && connections.get(host) === owner
          && host.CorridoraRum === api
          && current.state === 'granted' && current.revision === snapshot.revision;
      };
      if (needsInitialization && state === 'granted') {
        if (!installation || !api.init) return;
        try {
          api.init({
            endpoint: installation.endpoint,
            ingestKey: new URL(installation.scriptUrl).searchParams.get('ckid') ?? '',
            serviceName: installation.serviceName,
            tracePropagationOrigins: installation.tracePropagationOrigins,
            consent: 'pending',
          });
          needsInitialization = false;
        } catch {
          void api.setConsent('pending').catch(() => {});
          return;
        }
        // Initializing a host-supplied controller can synchronously invoke code
        // that withdraws consent. Never grant that obsolete decision afterward.
        if (!isCurrent()) return;
      }
      if (lastApplied?.api === api && lastApplied.state === state
        && lastApplied.revision === snapshot.revision) return;
      lastApplied = { api, state, revision: snapshot.revision };
      const validity = state === 'granted'
        ? { isCurrent, ...(snapshot.expiresAt != null ? { expiresAt: snapshot.expiresAt } : {}) }
        : undefined;
      void api.setConsent(state, validity).catch(() => {
        // A failed grant must not leave a partially started runtime authorized.
        if (!stopped && connections.get(host) === owner
          && state === 'granted' && host.CorridoraRum === api
          && consent.getSnapshot().revision === snapshot.revision)
          void api.setConsent('pending').catch(() => {});
      });
      return;
    }
    if (state !== 'granted' || !installation) return;
    // Script elements cannot reliably cancel evaluation once fetched. Adopt the
    // page's existing download across mounts instead of evaluating a second
    // bundle that could replace the only handle to its first runtime.
    if (installedScripts.has(host)) {
      needsInitialization = true;
      return;
    }
    const loading = document.createElement('script');
    const entry = { script: loading, config: installation };
    installedScripts.set(host, entry);
    loading.src = installation.scriptUrl;
    loading.async = true;
    loading.dataset.consent = 'pending';
    // Deliberately omit data-endpoint. Even a cached older bundle that ignores
    // data-consent stays inert until a supported API is verified above.
    needsInitialization = true;
    loading.addEventListener('load', sync, { once: true });
    loading.addEventListener('error', () => {
      loading.remove();
      if (installedScripts.get(host) === entry) installedScripts.delete(host);
    }, { once: true });
    document.head.append(loading);
  };
  // Capture loads from independently installed tags too, including tags that
  // complete after this application mounts.
  const loaded = (event: Event) => {
    if ((event.target as Element | null)?.tagName === 'SCRIPT') sync();
  };
  document.addEventListener('load', loaded, true);
  const unsubscribe = consent.subscribe(sync);
  return () => {
    stopped = true;
    unsubscribe();
    document.removeEventListener('load', loaded, true);
    // Keep our own pending script's load handler: removing a script element
    // cannot cancel evaluation, so a late controller must still receive denial.
    sync();
    if (connections.get(host) === owner) connections.delete(host);
  };
}
