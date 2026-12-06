import { getContext, setContext } from 'svelte';
import { seedAgents, seedDeliveries, seedJobs, seedResults } from './model.ts';
import type { TelescopeAgent, TelescopeDelivery, TelescopeJob, TelescopeResult } from './model.ts';
import { ACCOUNT_HISTORY_PREFIX, ANONYMOUS_HISTORY_KEY, SIGNUP_HISTORY_KEY, browserHistoryImport, libraryResult,
  normalizedEmail, persistSignupConsent, retainedBrowserHistory, restoreBrowserHistory, restoreSignupConsent, signupHistoryCanSync, UUID } from './browser-history.ts';
import type { HistoryChoice, SignupHistoryConsent } from './browser-history.ts';

const CONTEXT = Symbol('telescope-design-workspace');
const STORAGE_KEY = 'corridora.telescope.preview.v1';

/** Browser-local design state. No operation contacts a Telescope controller. */
export class TelescopeWorkspace {
  currentUserId = $state<string | null>(null);
  currentEmail = $state<string | null>(null);
  accountResults = $state<TelescopeResult[]>([]);
  anonymousResults = $state<TelescopeResult[]>([]);
  libraryResults = $state<TelescopeResult[]>([]);
  signupConsent = $state<SignupHistoryConsent | null>(null);
  syncPending = $state(false);
  syncNotice = $state('');
  libraryNotice = $state('');
  libraryLoading = $state(false);
  agents = $state<TelescopeAgent[]>([]);
  jobs = $state<TelescopeJob[]>([]);
  deliveries = $state<TelescopeDelivery[]>([]);
  layout = $state<'list' | 'grid'>('list');
  storageNotice = $state('');
  ready = $state(false);
  resetVersion = $state(0);

  constructor(readonly live = false, userId: string | null = null, email: string | null = null) {
    this.currentUserId = userId; this.currentEmail = email;
    if (!live) { this.accountResults = userId ? seedResults() : []; this.agents = seedAgents(); this.jobs = userId ? seedJobs() : []; this.deliveries = userId ? seedDeliveries() : []; }
  }

  get results(): TelescopeResult[] {
    const newest = (a: TelescopeResult, b: TelescopeResult) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt) || a.id.localeCompare(b.id);
    const account = this.currentUserId ? [...this.libraryResults, ...this.accountResults].sort(newest) : [];
    const seen = new Set(account.map(result => result.id));
    return [...account, ...this.anonymousResults.filter(result => !seen.has(result.id)).toSorted(newest)];
  }

  isBrowserResult(id: string): boolean { return this.anonymousResults.some(result => result.id === id); }

  setUser(userId: string | null, email: string | null = null): void {
    if (this.currentUserId === userId) { this.currentEmail = email; return; }
    this.currentUserId = userId; this.currentEmail = email;
    this.libraryResults = []; this.libraryNotice = ''; this.syncNotice = ''; this.libraryLoading = false;
    this.accountResults = !this.live && userId ? seedResults() : [];
    this.jobs = !this.live && userId ? seedJobs() : [];
    this.deliveries = !this.live && userId ? seedDeliveries() : [];
    if (this.ready) this.restore();
  }

  restore(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        this.layout = saved.layout === 'grid' ? 'grid' : 'list';
      }
      const anonymous = restoreBrowserHistory(localStorage.getItem(ANONYMOUS_HISTORY_KEY));
      this.anonymousResults = anonymous.results;
      const account = this.currentUserId ? restoreBrowserHistory(localStorage.getItem(ACCOUNT_HISTORY_PREFIX + this.currentUserId)) : null;
      this.accountResults = this.currentUserId ? [...account!.results, ...(!this.live ? seedResults() : [])] : [];
      this.jobs = [...(account?.jobs ?? anonymous.jobs), ...(!this.live && this.currentUserId ? seedJobs() : [])];
      this.signupConsent = restoreSignupConsent(localStorage.getItem(SIGNUP_HISTORY_KEY));
    } catch { this.storageNotice = 'Test history could not be restored from this browser. Your stored data has been retained.'; }
    this.ready = true;
  }

  savePreference(): void {
    if (!this.ready) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ layout: this.layout })); }
    catch { this.storageNotice = 'The view preference cannot be saved in this browser.'; }
  }

  private saveHistory(): void {
    if (!this.ready) return;
    try {
      const target = this.currentUserId ? ACCOUNT_HISTORY_PREFIX + this.currentUserId : ANONYMOUS_HISTORY_KEY;
      const results = this.currentUserId ? this.accountResults : this.anonymousResults;
      localStorage.setItem(target, JSON.stringify({ version: 1, results: results.filter(result => UUID.test(result.id)),
        jobs: this.jobs.filter(job => UUID.test(job.id)) }));
    } catch { this.storageNotice = 'Test history cannot be saved in this browser. Keep this page open to retain these runs.'; }
  }

  rememberSignupChoice(email: string, choice: HistoryChoice, ids = this.anonymousResults.map(result => result.id)): void {
    this.signupConsent = { version: 1, email: normalizedEmail(email), choice, ids: [...ids],
      requestedAt: new Date().toISOString(), completed: false };
    this.saveSignupChoice();
  }

  completeSignup(email: string): void {
    if (!this.signupConsent || this.signupConsent.email !== normalizedEmail(email)) return;
    this.signupConsent.completed = true; this.saveSignupChoice();
  }

  private saveSignupChoice(): void {
    let saved = false;
    try { saved = persistSignupConsent(localStorage, this.signupConsent); } catch { /* Storage access itself may be denied. */ }
    if (!saved) {
      this.signupConsent = null;
      this.storageNotice = 'Your history sync choice could not be saved. Previous runs will stay in this browser.';
    }
  }

  async loadAccountHistory(): Promise<void> {
    const userId = this.currentUserId;
    if (!userId || this.libraryLoading) return;
    this.libraryLoading = true;
    try {
      const loaded: TelescopeResult[] = [];
      for (let offset = 0; offset < 5000; offset += 100) {
        const response = await fetch(`/cbt/library-api/tests?limit=100&offset=${offset}`, { credentials: 'same-origin', cache: 'no-store' });
        const value = await response.json();
        if (!response.ok) throw new Error(value.message || 'Account test history is unavailable.');
        if (value.userId !== userId || !Array.isArray(value.runs) || value.runs.length > 100) throw new Error('The account library returned mismatched history.');
        loaded.push(...value.runs.map(libraryResult));
        if (!value.hasMore) break;
      }
      if (this.currentUserId === userId) { this.libraryResults = loaded; this.libraryNotice = ''; }
    } catch (error) { if (this.currentUserId === userId) this.libraryNotice = error instanceof Error ? error.message : 'Account test history is unavailable.'; }
    finally { if (this.currentUserId === userId) this.libraryLoading = false; }
  }

  async syncSignupHistory(): Promise<void> {
    const userId = this.currentUserId;
    if (!userId || this.syncPending) return;
    // Another tab may have replaced an older Yes with Keep. Re-read before every upload.
    try { this.signupConsent = restoreSignupConsent(localStorage.getItem(SIGNUP_HISTORY_KEY)); }
    catch { this.signupConsent = null; return; }
    if (!signupHistoryCanSync(this.signupConsent, this.currentEmail)) return;
    const consent = { ...this.signupConsent! };
    const stillConsented = (id: string): boolean => {
      try {
        const saved = restoreSignupConsent(localStorage.getItem(SIGNUP_HISTORY_KEY));
        return signupHistoryCanSync(saved, this.currentEmail) && saved!.requestedAt === consent.requestedAt
          && saved!.email === consent.email && saved!.ids.includes(id) && this.currentUserId === userId;
      } catch { return false; }
    };
    const ids = new Set(this.signupConsent!.ids);
    const records = this.anonymousResults.filter(result => ids.has(result.id));
    if (!records.length) { this.signupConsent = null; this.saveSignupChoice(); return; }
    this.syncPending = true; this.syncNotice = '';
    try {
      for (let index = 0; index < records.length; index++) {
        const batch = records.slice(index, index + 1);
        if (!stillConsented(batch[0].id)) { this.syncNotice = 'Your sync choice changed. Remaining runs have been kept in this browser.'; return; }
        const response = await fetch('/cbt/library-api/tests/import', { method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/json', 'x-telescope-history-user': userId }, body: JSON.stringify({ schemaVersion: 1, runs: batch.map(browserHistoryImport) }) });
        const value = await response.json();
        if (!response.ok) throw new Error(value.message || 'Previous runs could not be uploaded. They remain in this browser.');
        if (this.currentUserId !== userId) return;
        if (value.verified !== true || !Array.isArray(value.imported) || value.imported.length !== batch.length
          || new Set(value.imported.map((item: { localId: string }) => item.localId)).size !== batch.length
          || !batch.every(result => value.imported.some((item: { localId: string }) => item.localId === result.id)))
          throw new Error('The upload was not verified. Previous runs remain in this browser.');
        const imported = value.imported.map((item: { result: unknown }) => libraryResult(item.result));
        if (!stillConsented(batch[0].id)) { this.syncNotice = 'Your sync choice changed. Local runs have been retained.'; return; }
        const completed = new Set(batch.map(result => result.id));
        // Storage must succeed before the in-memory local copies are removed.
        const raw = restoreBrowserHistory(localStorage.getItem(ANONYMOUS_HISTORY_KEY));
        const next = retainedBrowserHistory(raw, this.anonymousResults, completed);
        localStorage.setItem(ANONYMOUS_HISTORY_KEY, JSON.stringify(next));
        this.anonymousResults = next.results;
        const remote = new Set(imported.map((result: TelescopeResult) => result.id));
        this.libraryResults = [...imported, ...this.libraryResults.filter(result => !remote.has(result.id))];
        if (this.signupConsent) { this.signupConsent.ids = this.signupConsent.ids.filter(id => !completed.has(id)); this.saveSignupChoice(); }
      }
      this.signupConsent = null; this.saveSignupChoice();
      this.syncNotice = 'Your previous runs have been uploaded to your account.';
    } catch (error) { this.syncNotice = error instanceof Error ? error.message : 'Previous runs could not be uploaded. They remain in this browser.'; }
    finally { this.syncPending = false; }
  }

  reset(): void {
    if (this.live) return;
    this.accountResults = this.currentUserId ? seedResults() : []; this.anonymousResults = []; this.agents = seedAgents();
    this.jobs = seedJobs(); this.deliveries = seedDeliveries();
    this.resetVersion++; this.saveHistory();
  }

  queueRun(input: Pick<TelescopeJob, 'name' | 'url' | 'agentId' | 'browser' | 'timeout' | 'device' | 'description' | 'advanced'>): TelescopeJob {
    const job: TelescopeJob = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString(), state: 'queued', delivery: 'waiting', resultId: null, attempts: 0 };
    this.jobs.unshift(job); this.saveHistory();
    return job;
  }

  advanceRun(id: string): void {
    const job = this.jobs.find(item => item.id === id);
    if (!job) return;
    if (job.state === 'queued') { job.state = 'running'; job.attempts++; this.saveHistory(); return; }
    if (job.state !== 'running') return;
    const agent = this.agents.find(item => item.id === job.agentId);
    const sample = seedResults()[0];
    const result: TelescopeResult = { ...sample, id: crypto.randomUUID(), name: job.name || 'Sample test',
      description: job.description, url: job.url, browser: job.browser, browserVersion: 'Sample',
      agent: agent?.name ?? 'Sample agent', capturedAt: new Date().toISOString(), timeout: job.timeout, advanced: { ...job.advanced },
      viewport: job.device === 'Desktop' ? '1440 × 900' : '390 × 844',
      ...(agent?.location ? { location: agent.location, locationDetails: { name: agent.location } } : {}) };
    if (this.currentUserId) this.accountResults.unshift(result); else this.anonymousResults.unshift(result);
    job.state = 'completed'; job.delivery = 'stored'; job.resultId = result.id; this.saveHistory();
  }

  cancelRun(id: string): void {
    const job = this.jobs.find(item => item.id === id);
    if (job && ['queued', 'running'].includes(job.state)) { job.state = 'cancelled'; job.delivery = 'waiting'; this.saveHistory(); }
  }

  retryRun(id: string): TelescopeJob | undefined {
    const job = this.jobs.find(item => item.id === id);
    if (!job || !['failed', 'cancelled'].includes(job.state)) return;
    const next = this.queueRun({ name: job.name, url: job.url, agentId: job.agentId, browser: job.browser, timeout: job.timeout, device: job.device, description: job.description, advanced: { ...job.advanced } });
    return next;
  }

  enrollAgent(name: string, location: string): TelescopeAgent {
    const agent: TelescopeAgent = { id: crypto.randomUUID(), name, location, platform: 'Awaiting connection',
      state: 'active', online: false, browsers: [], lastSeen: new Date().toISOString() };
    this.agents.unshift(agent);
    return agent;
  }

  agentAction(id: string, action: 'drain' | 'activate' | 'revoke'): void {
    const agent = this.agents.find(item => item.id === id);
    if (!agent || agent.state === 'revoked') return;
    agent.state = action === 'drain' ? 'draining' : action === 'revoke' ? 'revoked' : 'active';
    if (action === 'revoke') agent.online = false;
  }

  previewUpload(name: string, description: string): TelescopeResult {
    const result: TelescopeResult = { ...seedResults()[0], id: crypto.randomUUID(), name: name || 'Uploaded sample capture',
      description, source: 'upload', capturedAt: new Date().toISOString(), agent: 'ZIP upload' };
    if (this.currentUserId) this.accountResults.unshift(result); else this.anonymousResults.unshift(result);
    this.deliveries.unshift({ id: crypto.randomUUID(), resultId: result.id, destination: 'Team archive',
      state: 'pending', attempts: 0, updatedAt: new Date().toISOString(), error: '', history: [] });
    this.saveHistory(); return result;
  }

  deliveryAction(id: string, action: 'pause' | 'resume' | 'retry' | 'cancel' | 'process'): void {
    const delivery = this.deliveries.find(item => item.id === id);
    if (!delivery) return;
    delivery.updatedAt = new Date().toISOString();
    if (action === 'process') {
      if (delivery.state !== 'pending') return;
      delivery.attempts++; delivery.state = 'accepted'; delivery.error = '';
      delivery.history.push({ at: delivery.updatedAt, outcome: `Attempt ${delivery.attempts} · accepted (sample HTTP 202). Remote storage is not confirmed.` });
    } else {
      delivery.state = action === 'pause' ? 'paused' : action === 'cancel' ? 'cancelled' : 'pending';
      if (action === 'retry' || action === 'resume') delivery.error = '';
      delivery.history.push({ at: delivery.updatedAt, outcome: `Delivery ${delivery.state} in design preview` });
    }
  }
}

export function provideTelescope(live = false, userId: string | null = null, email: string | null = null): TelescopeWorkspace {
  return setContext(CONTEXT, new TelescopeWorkspace(live, userId, email));
}

export function useTelescope(): TelescopeWorkspace {
  return getContext<TelescopeWorkspace>(CONTEXT);
}
