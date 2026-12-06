export type AnalyticsConsentState = "pending" | "granted" | "denied";

export interface AnalyticsConsentSnapshot {
  readonly state: AnalyticsConsentState;
  readonly revision: number;
  /** Start of the current authorized observation window, in performance.now() milliseconds. */
  readonly grantedAt: number | null;
  readonly expiresAt: number | null;
  readonly persistenceError: boolean;
}

export interface AnalyticsConsentStore {
  getSnapshot(): AnalyticsConsentSnapshot;
  subscribe(callback: (snapshot: AnalyticsConsentSnapshot) => void): () => void;
  setChoice(choice: "granted" | "denied"): AnalyticsConsentSnapshot;
}

export const ANALYTICS_CONSENT_KEY = "corridora.analytics-consent.v2";
export const ANALYTICS_CONSENT_POLICY_VERSION = 2;
export const ANALYTICS_CONSENT_MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000;
export const OPEN_ANALYTICS_PREFERENCES_EVENT = "corridora:privacy-preferences";

export function openAnalyticsPreferences(): void {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(OPEN_ANALYTICS_PREFERENCES_EVENT));
}

interface ConsentRecord {
  policyVersion: number;
  choice: "granted" | "denied";
  decidedAt: number;
  expiresAt: number;
}

export interface ConsentHost {
  read(): string | null;
  write(value: string): void;
  remove(): void;
  now(): number;
  monotonicNow(): number;
  setTimer(callback: () => void, delay: number): unknown;
  clearTimer(timer: unknown): void;
  listen(check: () => void): () => void;
}

const pending: AnalyticsConsentSnapshot = Object.freeze({
  state: "pending",
  revision: 0,
  grantedAt: null,
  expiresAt: null,
  persistenceError: false,
});

function parseRecord(raw: string | null, now: number): ConsentRecord | null {
  try {
    const value = JSON.parse(raw ?? "null");
    if (
      !value ||
      value.policyVersion !== ANALYTICS_CONSENT_POLICY_VERSION ||
      !["granted", "denied"].includes(value.choice) ||
      !Number.isSafeInteger(value.decidedAt) ||
      !Number.isSafeInteger(value.expiresAt) ||
      value.decidedAt < 0 ||
      value.decidedAt > now ||
      value.expiresAt !== value.decidedAt + ANALYTICS_CONSENT_MAX_AGE_MS ||
      value.expiresAt <= now
    )
      return null;
    return value;
  } catch {
    return null;
  }
}

/** Browser-owned preferences, shared across the Corridora domain by its cookie host. */
export function createAnalyticsConsentStore(host: ConsentHost): AnalyticsConsentStore {
  let snapshot = pending;
  let fingerprint = "";
  let writeFailed = false;
  let timer: unknown;
  let stopListening: (() => void) | undefined;
  const listeners = new Set<(snapshot: AnalyticsConsentSnapshot) => void>();

  function refresh(): AnalyticsConsentSnapshot {
    let record: ConsentRecord | null = null;
    let persistenceError = writeFailed;
    try {
      if (!writeFailed) record = parseRecord(host.read(), host.now());
    } catch {
      persistenceError = true;
    }
    const state = record?.choice ?? "pending";
    const nextFingerprint = record
      ? `${record.choice}:${record.decidedAt}:${record.expiresAt}`
      : "";
    const changed =
      state !== snapshot.state ||
      nextFingerprint !== fingerprint ||
      persistenceError !== snapshot.persistenceError;
    if (changed) {
      fingerprint = nextFingerprint;
      snapshot = Object.freeze({
        state,
        revision: snapshot.revision + 1,
        grantedAt: state === "granted" ? host.monotonicNow() : null,
        expiresAt: record?.expiresAt ?? null,
        persistenceError,
      });
    }
    if (timer !== undefined) host.clearTimer(timer);
    timer = undefined;
    if (listeners.size && record) {
      timer = host.setTimer(
        () => {
          refresh();
        },
        Math.min(record.expiresAt - host.now(), 2_147_483_647),
      );
    }
    if (changed) {
      // A listener can synchronously withdraw. Each following listener receives
      // the latest snapshot, never a stale grant from this notification loop.
      for (const listener of [...listeners]) {
        try {
          listener(snapshot);
        } catch {
          /* One consumer cannot block withdrawal for another. */
        }
      }
    }
    return snapshot;
  }

  return {
    getSnapshot: refresh,
    subscribe(callback) {
      if (!listeners.size)
        stopListening = host.listen(() => {
          refresh();
        });
      // Refresh before adding so the initial notification is delivered once.
      refresh();
      listeners.add(callback);
      callback(snapshot);
      refresh(); // Schedule expiry now that a subscriber exists.
      return () => {
        listeners.delete(callback);
        if (!listeners.size) {
          stopListening?.();
          stopListening = undefined;
          if (timer !== undefined) host.clearTimer(timer);
          timer = undefined;
        }
      };
    },
    setChoice(choice) {
      if (choice !== "granted" && choice !== "denied") return refresh();
      const decidedAt = host.now();
      const record: ConsentRecord = {
        policyVersion: ANALYTICS_CONSENT_POLICY_VERSION,
        choice,
        decidedAt,
        expiresAt: decidedAt + ANALYTICS_CONSENT_MAX_AGE_MS,
      };
      try {
        host.write(JSON.stringify(record));
        // A failed/silent persistence layer must not turn an older saved grant
        // into the result of a withdrawal or a new choice.
        const saved = parseRecord(host.read(), host.now());
        if (!saved || saved.choice !== choice || saved.decidedAt !== decidedAt)
          throw new Error("Preference was not saved");
        writeFailed = false;
      } catch {
        writeFailed = true;
        try {
          host.remove();
        } catch {
          /* Collection stays closed for this visit. */
        }
      }
      return refresh();
    },
  };
}

export function createBrowserConsentHost(hostWindow: Window, hostDocument: Document): ConsentHost {
  const hostname = hostWindow.location.hostname;
  const sharedDomain = hostname === "corridora.ai" || hostname.endsWith(".corridora.ai");
  const domain = sharedDomain ? "; Domain=corridora.ai" : "";
  const secure = sharedDomain || hostWindow.location.protocol === "https:" ? "; Secure" : "";
  const attributes = `; Path=/; SameSite=Lax${secure}`;
  return {
    read() {
      const matches = hostDocument.cookie
        .split(";")
        .map((cookie) => cookie.trim())
        .filter((cookie) => cookie.startsWith(`${ANALYTICS_CONSENT_KEY}=`));
      // Ambiguous host/path cookies must never shadow a withdrawal.
      if (matches.length !== 1) return null;
      return decodeURIComponent(matches[0].slice(ANALYTICS_CONSENT_KEY.length + 1));
    },
    write(value) {
      if (sharedDomain) {
        // Remove an older host-only cookie before setting the shared choice.
        hostDocument.cookie = `${ANALYTICS_CONSENT_KEY}=; Max-Age=0${attributes}`;
      }
      hostDocument.cookie = `${ANALYTICS_CONSENT_KEY}=${encodeURIComponent(value)}; Max-Age=${ANALYTICS_CONSENT_MAX_AGE_MS / 1000}${attributes}${domain}`;
    },
    remove() {
      hostDocument.cookie = `${ANALYTICS_CONSENT_KEY}=; Max-Age=0${attributes}${domain}`;
      if (sharedDomain) hostDocument.cookie = `${ANALYTICS_CONSENT_KEY}=; Max-Age=0${attributes}`;
    },
    now: Date.now,
    monotonicNow: () => hostWindow.performance.now(),
    setTimer: (callback, delay) => hostWindow.setTimeout(callback, Math.max(0, delay)),
    clearTimer: (timer) => hostWindow.clearTimeout(timer as number),
    listen(check) {
      const cookieStore = (hostWindow as Window & { cookieStore?: EventTarget }).cookieStore;
      cookieStore?.addEventListener("change", check);
      // Cookies do not emit localStorage events. Poll as well, including on
      // browsers without Cookie Store or when it omits replacement events.
      const poll = hostWindow.setInterval(check, 1000);
      hostWindow.addEventListener("focus", check);
      hostWindow.addEventListener("pageshow", check);
      hostDocument.addEventListener("visibilitychange", check);
      return () => {
        cookieStore?.removeEventListener("change", check);
        hostWindow.clearInterval(poll);
        hostWindow.removeEventListener("focus", check);
        hostWindow.removeEventListener("pageshow", check);
        hostDocument.removeEventListener("visibilitychange", check);
      };
    },
  };
}

let browserStore: AnalyticsConsentStore | undefined;
function browser(): AnalyticsConsentStore | undefined {
  if (typeof window === "undefined") return;
  return (browserStore ??= createAnalyticsConsentStore(createBrowserConsentHost(window, document)));
}

/** SSR-safe facade; the actual store and storage access are browser-only. */
export const analyticsConsent: AnalyticsConsentStore = {
  getSnapshot: () => browser()?.getSnapshot() ?? pending,
  subscribe(callback) {
    const store = browser();
    if (store) return store.subscribe(callback);
    callback(pending);
    return () => {};
  },
  setChoice: (choice) => browser()?.setChoice(choice) ?? pending,
};
