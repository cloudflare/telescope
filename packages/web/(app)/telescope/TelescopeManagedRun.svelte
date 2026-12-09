<script lang="ts">
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  import NumberField from '@corridora/design-system/components/NumberField.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import TelescopeBulkOptions from '../../src/lib/host/TelescopeBulkOptions.svelte';
  import Tooltip from '@corridora/design-system/components/Tooltip.svelte';
  import TelescopeCpuOptions from '../../src/lib/host/TelescopeCpuOptions.svelte';
  import TelescopeAdvancedSettings from '../../src/lib/host/TelescopeAdvancedSettings.svelte';
  import TelescopeRunChecks from '../../src/lib/host/TelescopeRunChecks.svelte';
  import TelescopeRunCharge from '../../src/lib/host/TelescopeRunCharge.svelte';
  import TelescopeRunAllowance from '../../src/lib/host/TelescopeRunAllowance.svelte';
  import TelescopePublicResultLink from '../../src/lib/host/TelescopePublicResultLink.svelte';
  import TelescopeScriptEditor from '../../src/lib/host/TelescopeScriptEditor.svelte';
  import TelescopeWorkspaceSelect from '../../src/lib/host/TelescopeWorkspaceSelect.svelte';
  import TelescopeCaptureControls from '../../src/lib/host/TelescopeCaptureControls.svelte';
  import { createTelescopeCaptureDraft, parseTelescopeCaptureDraft } from '../../src/lib/host/telescope-capture-controls.ts';
  import { TELESCOPE_RESULTS_PATH, telescopeResultHref } from '../../src/lib/host/experience-telescope.ts';
  import { TELESCOPE_TENANT_HEADER, telescopeWorkspaceHref } from '../../src/lib/host/telescope-workspace.ts';
  import {
    TELESCOPE_MAX_CPU_THROTTLE,
    TELESCOPE_MAX_RUN_COUNT,
    TELESCOPE_MAX_SCRIPT_STEPS,
    TELESCOPE_MAX_STEP_VALUE_LENGTH,
    TELESCOPE_MAX_VIEWPORT_DIMENSION,
    formatTelescopeScriptText,
    parseTelescopeCaptureSettings,
    parseTelescopeScriptSteps,
    parseTelescopeScriptText,
    supportsTelescopeCpuThrottle,
    telescopeRunCharge,
    type TelescopeScriptStep,
  } from '../../src/lib/shared/telescope-run-options.ts';
  import { telescopeLocationHref } from '../../src/lib/location-paths.ts';

  const runStatusLabels = {
    scheduled: 'Scheduled', running: 'Running', passed: 'Completed', failed: 'Failed', cancelled: 'Cancelled',
  } as const;
  type Publication = { status: 'pending' } | { status: 'saved'; resultId?: string; isPublic?: boolean };
  type Run = {
    id: string;
    status: keyof typeof runStatusLabels;
    url: string;
    browser: string;
    name: string | null;
    createdAt: string;
    cancelRequested: boolean;
    publication?: Publication;
    publicResult?: boolean;
    runNumber?: number;
    repeatView?: boolean;
  };
  type QuotaWindow = { limit: string | null; used: number; resetsAt: string };
  type Quota = { daily: QuotaWindow; monthly: QuotaWindow };
  type RunResponse = { run: Run; runs?: Run[]; quota?: Quota };

  class RunRequestError extends Error {
    readonly status: number;
    readonly retryAfter: number;
    readonly quota?: Quota;

    constructor(message: string, status: number, retryAfter: number, quota?: Quota) {
      super(message);
      this.status = status;
      this.retryAfter = retryAfter;
      this.quota = quota;
    }
  }

  let { id = '' }: { id?: string } = $props();
  let target = $state('');
  let bulkText = $state('');
  const bulkUrls = $derived(bulkText.split(/\r?\n/).map(url => url.trim()).filter(Boolean));
  const bulkCount = $derived(1 + bulkUrls.length);
  const bulkProgress = $derived(page.url.searchParams.get('batch') === '1');
  let publicResult = $state(false);
  let name = $state('');
  let browser = $state<string>('chrome');
  let captureDraft = $state(createTelescopeCaptureDraft());
  const agent = $derived(page.data.managedAgent);
  const effectiveBrowser = $derived(browser);
  const extended = $derived(parseTelescopeCaptureDraft(captureDraft, effectiveBrowser));
  const browsers = $derived(page.data.localBrowsers as { value: string; label: string }[]);
  const browserAvailable = $derived(browsers.some(option => option.value === effectiveBrowser));
  let timeout = $state<number | undefined>(30);
  let runCount = $state<number | undefined>(1);
  const bulkValid = $derived(bulkCount * (runCount ?? 1) <= 20);
  let repeatView = $state(false);
  let lighthouse = $state(false);
  let width = $state<number>();
  let height = $state<number>();
  let cpuThrottle = $state<number | undefined>(1);
  const cpuEmulationAvailable = $derived(supportsTelescopeCpuThrottle(effectiveBrowser));
  const viewportSettings = $derived(parseTelescopeCaptureSettings({ width, height }, effectiveBrowser));
  const cpuSettings = $derived(parseTelescopeCaptureSettings({ cpuThrottle: cpuEmulationAvailable ? cpuThrottle : undefined }, effectiveBrowser));
  const captureSettingsError = $derived(!viewportSettings
    ? `Enter viewport dimensions as whole numbers from 1 to ${TELESCOPE_MAX_VIEWPORT_DIMENSION} pixels.`
    : !cpuSettings ? `Enter a CPU slowdown from 1× to ${TELESCOPE_MAX_CPU_THROTTLE}×.` : '');
  let validScript = $state<TelescopeScriptStep[] | null>([]);
  const validCount = $derived(runCount !== undefined && Number.isInteger(runCount) && runCount >= 1 && runCount <= TELESCOPE_MAX_RUN_COUNT);
  const charge = $derived(telescopeRunCharge({ runCount: runCount ?? 1, repeatView, lighthouse, scriptSteps: validScript ?? [] }));
  let run = $state<Run>();
  let groupedRuns = $state<Run[]>([]);
  let error = $state('');
  let quota = $state<Quota>();
  let quotaLoading = $state(true);
  let quotaError = $state('');
  let quotaVersion = $state(0);
  let retryAt = $state<Date>();
  let loading = $state(true);
  let busy = $state(false);
  let lastSubmission: { draft: string; requestId: string } | undefined;
  let statusVersion = $state(0);
  const active = $derived(run && isActive(run));
  const workspace = $derived(page.data.telescopeWorkspace);
  const workspaceName = $derived(page.data.telescopeMemberships.find((item: { id: string; name: string }) => item.id === workspace)?.name ?? 'Personal');
  const resultsHref = $derived(telescopeWorkspaceHref(page.data.runLocationCentralHref, workspace));

  function isActive(run: Run) {
    return run.status === 'scheduled' || run.status === 'running';
  }

  function needsPolling(run: Run) {
    return isActive(run) || run.publication?.status === 'pending';
  }

  function savedResultHref(run: Run) {
    if (run.publication?.status !== 'saved' || !run.publication.resultId) return undefined;
    const path = telescopeResultHref(run.publication.resultId, TELESCOPE_RESULTS_PATH, workspace, run.publication.isPublic === true);
    return new URL(path, page.data.runLocationCentralHref).href;
  }

  function publicResultHref(run: Run) {
    if (run.publication?.status !== 'saved' || run.publication.isPublic !== true || !run.publication.resultId) return undefined;
    return new URL(telescopeResultHref(run.publication.resultId, TELESCOPE_RESULTS_PATH), page.data.runLocationCentralHref).href;
  }

  async function selectWorkspace(next: string | undefined) {
    if (busy || next === workspace) return;
    busy = true;
    error = '';
    quota = undefined;
    retryAt = undefined;
    try {
      await goto(telescopeWorkspaceHref(page.url.pathname + page.url.search, next), { replaceState: true, noScroll: true, keepFocus: true });
    } catch { error = 'Could not change workspace. Try again.'; }
    finally { busy = false; }
  }

  async function request(path: string, init: RequestInit, scope?: string, batch = bulkProgress): Promise<RunResponse> {
    const headers = new Headers(init.headers);
    if (scope) headers.set(TELESCOPE_TENANT_HEADER, scope);
    const response = await fetch(telescopeLocationHref(`/cbt/managed-api/${batch ? 'batches' : 'runs'}${path}`, base), {
      ...init, headers, redirect: 'error', credentials: 'same-origin', cache: 'no-store',
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new RunRequestError(typeof value.error === 'string' ? value.error : 'Cross Browser Test (CBT) is temporarily unavailable.',
        response.status, Number(response.headers.get('retry-after')) || 0, value.quota);
    }
    return value;
  }

  $effect(() => {
    const scope = workspace;
    const version = quotaVersion;
    const controller = new AbortController();
    const headers = new Headers();
    if (scope) headers.set(TELESCOPE_TENANT_HEADER, scope);
    quota = undefined;
    quotaLoading = true;
    quotaError = '';
    let timer: number | undefined;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      window.clearTimeout(timer);
      try {
        const response = await fetch(telescopeLocationHref('/cbt/managed-api/quota', base), {
          headers, signal: controller.signal, credentials: 'same-origin', redirect: 'error', cache: 'no-store',
        });
        const value = await response.json();
        if (!response.ok || !value.quota) throw new Error('quota unavailable');
        if (controller.signal.aborted || version !== quotaVersion) return;
        quota = value.quota;
        quotaError = '';
      } catch {
        if (!controller.signal.aborted) quotaError = 'Could not refresh your run allowance. Limits are checked when you submit.';
      } finally {
        pending = false;
        if (!controller.signal.aborted) {
          quotaLoading = false;
          timer = window.setTimeout(() => void refresh(), 30_000);
        }
      }
    }
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => { controller.abort(); window.clearTimeout(timer); window.removeEventListener('focus', onFocus); };
  });

  $effect(() => {
    if (!id) return;
    const version = statusVersion;
    const scope = workspace;
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      let nextDelay = 3_000;
      try {
        const current = await request(`/${encodeURIComponent(id)}`, { signal: controller.signal }, scope);
        if (controller.signal.aborted || statusVersion !== version) return;
        run = current.run;
        groupedRuns = current.runs ?? [];
        error = '';
        if (!needsPolling(run) && !groupedRuns.some(needsPolling)) return;
      } catch (failure) {
        if (controller.signal.aborted) return;
        error = failure instanceof Error ? failure.message : 'Could not check test status.';
        if (failure instanceof RunRequestError && [401, 403, 404].includes(failure.status)) return;
        if (failure instanceof RunRequestError && failure.retryAfter) nextDelay = Math.min(failure.retryAfter * 1000, 300_000);
        else nextDelay = 10_000;
      } finally {
        if (!controller.signal.aborted) loading = false;
      }
      if (!controller.signal.aborted) timer = window.setTimeout(() => void refresh(), nextDelay);
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  });

  function checkStatus() {
    error = '';
    loading = true;
    statusVersion++;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const scope = workspace;
    if (busy || !browserAvailable || !validCount || !validScript || !viewportSettings || !cpuSettings || !bulkValid || !extended.options) return;
    busy = true;
    error = '';
    retryAt = undefined;
    const options = {
      url: target.trim(), name: name.trim(), ...(browser ? { browser } : {}), timeout: (timeout ?? 30) * 1000, publicResult,
      ...extended.options,
      ...(runCount && runCount > 1 ? { runCount } : {}),
      ...(repeatView ? { repeatView } : {}),
      ...(lighthouse ? { lighthouse } : {}),
      ...(validScript.length ? { scriptSteps: validScript } : {}),
      ...viewportSettings,
      ...cpuSettings,
    };
    const draft = JSON.stringify({ options, scope, bulkUrls });
    try {
      if (lastSubmission?.draft !== draft) lastSubmission = { draft, requestId: crypto.randomUUID() };
      const created = await request('', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(bulkUrls.length ? { tests: [target.trim(), ...bulkUrls].map(url => ({ ...options, url })), requestId: lastSubmission.requestId }
          : { ...options, requestId: lastSubmission.requestId }),
      }, scope, bulkUrls.length > 0);
      if (created.quota) quota = created.quota;
      publicResult = false;
      await goto(telescopeWorkspaceHref(telescopeLocationHref(`/cbt/runs/${encodeURIComponent(created.run.id)}${bulkUrls.length ? "?batch=1" : ""}`, base), scope));
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not schedule the test.';
      if (failure instanceof RunRequestError) {
        if (failure.quota) quota = failure.quota;
        if (failure.retryAfter) retryAt = new Date(Date.now() + failure.retryAfter * 1000);
      }
    } finally {
      busy = false;
    }
  }

  async function cancel() {
    if (busy || !run || !active || run.cancelRequested) return;
    busy = true;
    error = '';
    try {
      const cancelled = await request(`/${encodeURIComponent(run.id)}/cancel`, { method: 'POST' }, workspace);
      statusVersion++;
      run = cancelled.run;
      groupedRuns = cancelled.runs ?? [];
    } catch (failure) {
      error = failure instanceof Error ? failure.message : 'Could not cancel the test.';
    } finally {
      busy = false;
    }
  }
</script>

{#snippet runStatus(item: Run, includeResult: boolean)}
  {@const savedHref = includeResult ? savedResultHref(item) : undefined}
  {@const shareHref = includeResult ? publicResultHref(item) : undefined}
  <div class="run-status">
    <StatusBadge label={runStatusLabels[item.status]} tone={item.status === 'passed' ? 'good' : item.status === 'failed' ? 'critical' : 'neutral'}/>
    {#if includeResult && item.publication?.status === 'pending'}<StatusBadge label="Uploading to Corridora" tone="info"/>{/if}
    {#if includeResult && item.publication?.status === 'saved'}<StatusBadge label="Uploaded" tone="good"/>{/if}
    {#if savedHref}<p>{workspace ? `Saved to ${workspaceName}.` : 'Saved to your Corridora account.'}</p>{/if}
    {#if item.cancelRequested && isActive(item)}<p>Cancellation requested.</p>{/if}
    {#if shareHref}<TelescopePublicResultLink href={shareHref}/>{/if}
  </div>
{/snippet}

{#if !id}
  <form onsubmit={submit}>
    <Panel title="Test setup">
      <AuthFeedback message={error} tone="error"/>
      {#if !browsers.length}<AuthFeedback message="No installed browsers are available at this location." tone="error"/>{/if}
      {#if retryAt}<p>Next available run <time datetime={retryAt.toISOString()}>{retryAt.toLocaleString()}</time></p>{/if}
      <div class="options">
        <TelescopeWorkspaceSelect workspaces={page.data.telescopeMemberships} {workspace} disabled={busy}
          onchange={next => void selectWorkspace(next)} hint="The selected workspace owns the results and uses its run allowance."/>
        <TelescopeRunAllowance {quota} loading={quotaLoading} error={quotaError} onretry={() => { quotaVersion++; }}/>
        <div class="fields">
          <div class="url-fields">
            <TextField label="URL" type="url" bind:value={target} maxlength={2048}
              placeholder="https://example.com/" required disabled={busy}/>
            <TelescopeRunChecks bind:lighthouse bind:repeatView bind:publicResult disabled={busy}/>
            <div class="run-submit-action">
              <ButtonGroup label="Test run" align="start">
                <button type="submit" disabled={busy || !browserAvailable || !validCount || !validScript || !!captureSettingsError || !bulkValid || !extended.options}
                  data-tone="primary">{busy ? 'Scheduling…' : 'Run test'}</button>
              </ButtonGroup>
            </div>
          </div>
          <SelectField label="Browser" bind:value={browser} options={browsers} required disabled={busy || !browsers.length}/>
          <TextField label="Test name" bind:value={name} maxlength={120} placeholder="Optional" disabled={busy}/>
        </div>
        <TelescopeAdvancedSettings>
          {#snippet runs()}
            <div class="runs-fields">
              <fieldset>
                <legend>General</legend>
                <div class="run-options">
                  <NumberField label="Number of runs" bind:value={runCount} min={1} max={TELESCOPE_MAX_RUN_COUNT} required disabled={busy}/>
                  <CheckboxField hintDisplay="tooltip" label="Enable debug logging" bind:checked={captureDraft.debug} disabled={busy} hint="Configuration credentials are excluded from debug logs."/>
                </div>
              </fieldset>
              <fieldset>
                <legend>Timing</legend>
                <div class="run-options">
                  <NumberField label="Timeout" bind:value={timeout} min={1} max={120} unit="seconds" required disabled={busy}/>
                  <NumberField hintDisplay="tooltip" label="Filmstrip frame rate" bind:value={captureDraft.frameRate} min={1} max={60} unit="FPS" required disabled={busy}/>
                </div>
              </fieldset>
            </div>
          {/snippet}
          {#snippet throttling()}
            <div class="throttling-fields">
              <fieldset>
                <legend><span class="legend-help">Viewport <Tooltip content="Each dimension overrides the device profile or browser default independently." label="About Viewport"/></span></legend>
                <div class="viewport-fields">
                  <NumberField label="Width" bind:value={width} min={1} max={TELESCOPE_MAX_VIEWPORT_DIMENSION} unit="px" disabled={busy}/>
                  <NumberField label="Height" bind:value={height} min={1} max={TELESCOPE_MAX_VIEWPORT_DIMENSION} unit="px" disabled={busy}/>
                </div>
              </fieldset>
              <fieldset>
                <legend>Emulation</legend>
                <div class="emulation-fields">
                  <TelescopeCpuOptions bind:value={cpuThrottle} available={cpuEmulationAvailable} max={TELESCOPE_MAX_CPU_THROTTLE} disabled={busy}/>
                  <TelescopeCaptureControls section="throttling" bind:draft={captureDraft} devices={agent.devices} disabled={busy}/>
                </div>
              </fieldset>
            </div>
          {/snippet}
          {#snippet requests()}<TelescopeCaptureControls section="requests" bind:draft={captureDraft} disabled={busy}/>{/snippet}
          {#snippet browser()}<TelescopeCaptureControls section="browser" bind:draft={captureDraft} disabled={busy}/>{/snippet}
          {#snippet scripting()}
            <TelescopeScriptEditor bind:steps={validScript} disabled={busy}
              maxSteps={TELESCOPE_MAX_SCRIPT_STEPS} maxStepValueLength={TELESCOPE_MAX_STEP_VALUE_LENGTH}
              parseSteps={parseTelescopeScriptSteps} parseText={parseTelescopeScriptText} formatText={formatTelescopeScriptText}/>
            <TelescopeCaptureControls section="scripting" bind:draft={captureDraft} disabled={busy}/>
          {/snippet}
          {#snippet bulk()}<TelescopeBulkOptions bind:value={bulkText} disabled={busy}/>{/snippet}
        </TelescopeAdvancedSettings>
        {#if captureSettingsError}<p class="charge-note" role="status">{captureSettingsError}</p>{/if}
        {#if extended.error}<AuthFeedback message={extended.error} tone="error"/>{/if}
        <TelescopeRunCharge {charge} count={bulkCount} {workspaceName}
          error={!bulkValid ? 'Use up to 20 total runs across all URLs and repetitions.'
            : !validCount ? `Enter a number of runs from 1 to ${TELESCOPE_MAX_RUN_COUNT} to see the charge.`
            : !validScript ? 'Correct the scripted steps to see the run charge.' : ''}/>
      </div>
    </Panel>
  </form>
{:else}
  {@const savedHref = run && !groupedRuns.length ? savedResultHref(run) : undefined}
  <Panel title={run?.name || 'Test progress'}>
    <AuthFeedback message={error} tone="error"/>
    <p>Workspace: {workspaceName}</p>
    <TelescopeRunAllowance {quota} loading={quotaLoading} error={quotaError} onretry={() => { quotaVersion++; }}/>
    {#if loading}<p role="status">Loading test status…</p>{/if}
    {#if run?.publicResult === true && (active || run.publication?.status === 'pending')}
      <p>The public link will appear after the saved report is available.</p>
    {/if}
    {#if run}
      <div aria-live="polite" class="progress">
        {@render runStatus(run, !groupedRuns.length)}
        <p class="target">{run.url} · {browsers.find(option => option.value === run?.browser)?.label ?? run.browser}</p>
        {#if run.repeatView}<p class="target">Each run includes a first view and a repeat view.</p>{/if}
        {#each groupedRuns as child, index (child.id)}
          {@const childHref = savedResultHref(child)}
          <Panel title={`Run ${child.runNumber ?? index + 1}`} variant="nested">
            <p class="target">{child.url}</p>
            {@render runStatus(child, true)}
            {#if childHref}
              <ButtonGroup label={`Run ${child.runNumber ?? index + 1} result`} align="start">
                <a href={childHref} data-tone="primary" data-sveltekit-reload>View saved result</a>
              </ButtonGroup>
            {/if}
          </Panel>
        {/each}
      </div>
    {/if}
    <ButtonGroup label="Test progress actions" align="start">
      {#if run && active && !run.cancelRequested}
        <button type="button" disabled={busy} onclick={cancel}>{groupedRuns.length ? 'Cancel unfinished runs' : 'Cancel run'}</button>
      {/if}
      {#if error && !loading}<button type="button" disabled={busy} onclick={checkStatus}>Check again</button>{/if}
      {#if savedHref}<a href={savedHref} data-tone="primary" data-sveltekit-reload>View saved result</a>{/if}
      <a href={page.data.runTestHref}>Run another test</a>
      <a href={resultsHref}>Workspace results</a>
    </ButtonGroup>
  </Panel>
{/if}

<style>
  form, .options, .fields, .url-fields, .runs-fields, .run-options, .throttling-fields, .emulation-fields, .viewport-fields, .progress { display: grid; gap: var(--space-4); }
  .fields { grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: start; }
  .url-fields { gap: var(--space-2); }
  p, ul { color: var(--muted); }
  .legend-help { display: inline-flex; align-items: center; gap: var(--space-2); }
  .viewport-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .runs-fields, .throttling-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .throttling-fields p { margin: 0; }
  fieldset { min-width: 0; margin: 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius); }
  .run-submit-action :global(button) { width: 100%; }
  .charge-note { margin-bottom: 0; }
  .target { margin: 0; overflow-wrap: anywhere; }
  @media (max-width: 700px) { .fields, .runs-fields, .viewport-fields, .throttling-fields { grid-template-columns: 1fr; } }
</style>
