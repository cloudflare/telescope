<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import NumberField from '@corridora/design-system/components/NumberField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import TelescopeLcp from '../../src/lib/host/TelescopeLcp.svelte';
  import TelescopeReport from './TelescopeReport.svelte';
  import { dateTime, historyProvenance, resultHref } from './model.ts';
  import type { TelescopeResult } from './model.ts';
  import { activeLocalStatuses, localRequest, localResult } from './localModel.ts';
  import type { LocalJob, LocalResultDetail, LocalResultSummary } from './localModel.ts';
  import { useTelescope } from './workspace.svelte.ts';
  import { telescopeLocationHref } from '../../src/lib/location-paths.ts';

  let { view = 'home', id = '' }: { view?: string; id?: string } = $props();
  let jobs = $state<LocalJob[]>([]);
  let results = $state<LocalResultSummary[]>([]);
  let result = $state<TelescopeResult | null>(null);
  let loading = $state(true);
  let error = $state('');
  let busy = $state(false);
  let target = $state('');
  let name = $state('');
  let browser = $state<string>(page.data.localBrowser ?? '');
  let timeout = $state<number | undefined>(30);
  const loggedIn = $derived(Boolean(page.data.session));
  const runLocation = $derived(page.data.runLocation === true);
  const workspace = useTelescope();
  function historyRow(item: TelescopeResult, saved: string) {
    return { id: item.id, name: item.name, browser: item.browser, capturedAt: item.capturedAt, saved,
      capture: item, provenance: historyProvenance(item) };
  }
  const savedCaptures = $derived.by(() => {
    const account = [
      ...results.map(item => ({ id: item.testId, name: item.name || item.url, browser: item.browser || 'Unknown browser', capturedAt: item.date, saved: 'This server', capture: undefined, provenance: undefined })),
      ...workspace.libraryResults.map(item => historyRow(item, 'Account')),
    ].sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt));
    const ids = new Set(account.map(item => item.id));
    return [...account, ...workspace.anonymousResults.filter(item => !ids.has(item.id))
      .toSorted((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))
      .map(item => historyRow(item, 'This browser'))];
  });
  const job = $derived(jobs.find(item => item.id === id));
  const supported = $derived(['home', 'run', 'runs', 'results'].includes(view));
  const browsers = $derived(page.data.localBrowsers as { value: string; label: string }[]);
  const browserAvailable = $derived(browsers.some(option => option.value === browser));

  function request<T>(path: string, init?: RequestInit) {
    return localRequest<T>(path, init, base);
  }

  onMount(() => {
    if (!loggedIn || !supported || (runLocation && view !== 'runs')) { loading = false; return; }
    const controller = new AbortController();
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || controller.signal.aborted) return;
      refreshing = true;
      try {
        if (runLocation) {
          const current = await request<{ job: LocalJob }>(`jobs/${encodeURIComponent(id)}`, { signal: controller.signal });
          if (!controller.signal.aborted) jobs = [current.job];
        } else if (view === 'results' && id) {
          const detail = await request<LocalResultDetail>(`results/${encodeURIComponent(id)}`, { signal: controller.signal });
          if (!controller.signal.aborted) result = localResult(detail);
        } else {
          const [nextJobs, nextResults] = await Promise.all([
            request<{ jobs: LocalJob[] }>('jobs', { signal: controller.signal }),
            request<{ results: LocalResultSummary[] }>('results', { signal: controller.signal }),
          ]);
          if (!controller.signal.aborted) { jobs = nextJobs.jobs; results = nextResults.results; }
        }
        if (!controller.signal.aborted) error = '';
      } catch (failure) { if (!controller.signal.aborted) error = (failure as Error).message; }
      finally { if (!controller.signal.aborted) loading = false; refreshing = false; }
    };
    void refresh();
    const interval = view === 'results' && id ? undefined : setInterval(() => { void refresh(); }, 3000);
    return () => { controller.abort(); if (interval) clearInterval(interval); };
  });

  async function run(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !browserAvailable) return;
    busy = true; error = '';
    try {
      const created = await request<{ job: LocalJob }>('jobs', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, requestId: crypto.randomUUID(), options: { url: target, browser, timeout: (timeout ?? 30) * 1000 } }),
      });
      await goto(telescopeLocationHref(`/cbt/runs/${encodeURIComponent(created.job.id)}`, base));
    } catch (failure) { error = (failure as Error).message; }
    finally { busy = false; }
  }

  async function cancel(job: LocalJob) {
    busy = true; error = '';
    try {
      const next = await request<{ job: LocalJob }>(`jobs/${encodeURIComponent(job.id)}/cancel`, { method: 'POST' });
      jobs = jobs.map(item => item.id === next.job.id ? next.job : item);
    } catch (failure) { error = (failure as Error).message; }
    finally { busy = false; }
  }
</script>

<div class="local-workspace">
  {#if !loggedIn}
    <Panel title="Log in to use this server"><p>Use your Corridora account to run tests and view this server's saved captures.</p><ButtonGroup label="Local workspace access" align="start"><a href={page.data.loginHref} data-tone="primary">Log In</a></ButtonGroup></Panel>
  {:else if !supported}
    <Panel title="This deployment keeps results here"><p>Tests run on this server and save their captures here. Uploads, ZIP forwarding, and remote agent enrollment are disabled.</p><ButtonGroup label="Local workspace navigation" align="start"><a href={page.data.runTestHref}>Run a test</a><a href="/cbt/results">Saved results</a></ButtonGroup></Panel>
  {:else}
    {#if error}<Panel title="Local workspace unavailable"><p role="alert">{error}</p><ButtonGroup label="Retry workspace" align="start"><a href={page.url.pathname + page.url.search} data-sveltekit-reload>Retry</a></ButtonGroup></Panel>{/if}
    {#if view === 'results' && id}
      {#if result}<TelescopeReport {result}/>{:else if loading}<p role="status">Loading this server's capture…</p>{/if}
    {:else}
      {#if view === 'home'}
        <Panel title="Test from this server"><p>Run a real browser on this server. Saved captures remain on this host; results are not uploaded or forwarded to another service.</p><ButtonGroup label="Local workspace actions" align="start"><a href={page.data.runTestHref} data-tone="primary">Run a test</a><a href="/cbt/results">Saved results</a></ButtonGroup></Panel>
      {/if}
      {#if view === 'run'}
        <Panel title="Run a test on this server">
          {#if !browsers.length}<p role="alert">No installed browsers are available at this location.</p>{/if}
          <form onsubmit={run}>
            <div class="fields"><TextField hintDisplay="tooltip" hint="The target and its assets are reached from this server." label="URL" type="text" bind:value={target} placeholder="http://127.0.0.1:8080/" required/>
              <TextField label="Test name" bind:value={name} placeholder="Optional name"/>
              <SelectField label="Browser" bind:value={browser} options={browsers} required disabled={busy || !browsers.length}/>
              <NumberField label="Timeout (seconds)" bind:value={timeout} min={1} max={600} required/>
            </div>
            <ButtonGroup label="Run local test" align="start"><button type="submit" data-tone="primary" disabled={busy || !browserAvailable}>{busy ? 'Queuing…' : 'Run test'}</button></ButtonGroup>
          </form>
        </Panel>
      {/if}
      {#if view === 'runs'}
        {#if job}<Panel title={job.name || job.options.url}><StatusBadge label={job.status} tone={job.status === 'passed' ? 'good' : job.status === 'failed' ? 'critical' : 'neutral'}/><p>{job.options.url} · {job.options.browser || 'Browser default'}</p>{#if job.error}<p role="alert">{job.error}</p>{/if}<ButtonGroup label="Test run actions" align="start">{#if activeLocalStatuses.has(job.status)}<button type="button" disabled={busy} onclick={() => cancel(job)}>Cancel run</button>{/if}{#if runLocation}<a href={page.data.runLocationCentralHref}>Account results</a>{:else if job.testId && !activeLocalStatuses.has(job.status)}<a href={resultHref(job.testId)}>Open saved capture</a>{/if}<a href={page.data.runTestHref}>Run another test</a></ButtonGroup></Panel>
        {:else if !loading && !error}<Panel title="Run not found"><p>This server has no saved run with that ID.</p></Panel>{/if}
      {/if}
      {#if !runLocation && ['home', 'run'].includes(view)}
        <Panel title="Runs on this server">
          {#if loading}<p role="status">Loading runs…</p>{:else if !jobs.length}<p>No tests have been queued yet.</p>{:else}
          <ul class="records">{#each jobs as item (item.id)}<li><a href={`/cbt/runs/${encodeURIComponent(item.id)}`}>{item.name || item.options.url}</a><span>{item.options.browser} · {item.status} · {dateTime(item.createdAt)}</span></li>{/each}</ul>{/if}
        </Panel>
      {/if}
    {/if}
  {/if}
  {#if ['home', 'results'].includes(view) && !id}
    <Panel title={view === 'home' ? 'Last 5 results' : 'Saved captures'}>
      {#snippet actions()}{#if view === 'home'}<a href="/cbt/results">View all results</a>{/if}{/snippet}
      {#if savedCaptures.length}
        <ul class="records">{#each (view === 'home' ? savedCaptures.slice(0, 5) : savedCaptures) as item (item.id)}
          <li>
            <a href={resultHref(item.id)}>{item.name}</a>
            <span>{item.browser} · {item.saved} · {dateTime(item.capturedAt)}
              {#if item.capture} · LCP <TelescopeLcp summary={item.capture.summary} legacy={item.capture.metrics.lcp}/>{/if}
              {#if item.provenance} · {item.provenance}{/if}
            </span>
          </li>
        {/each}</ul>
      {:else if loading}<p role="status">Loading captures…</p>{:else}<p>No captures have been saved yet. Browser history stays on this device until you choose to sync it during signup.</p>{/if}
      {#if workspace.libraryNotice}<p role="status">{workspace.libraryNotice}</p>{/if}
    </Panel>
  {/if}
</div>

<style>
  .local-workspace {display:grid;gap:var(--space-5);}
  .fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4);}
  form,p {display:grid;gap:var(--space-4);}
  p {margin:var(--space-3) 0;color:var(--muted);line-height:1.6;}
  .records {display:grid;gap:var(--space-3);padding:0;margin:0;list-style:none;}
  .records li {display:grid;gap:var(--space-1);padding:var(--space-3) 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere;}
  .records span {font-size:var(--font-size-ui);color:var(--muted);}
  @media(max-width:650px) {.fields {grid-template-columns:1fr;}}
</style>
