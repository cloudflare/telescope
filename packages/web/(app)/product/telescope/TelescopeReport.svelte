<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import HarWaterfall from '@corridora/design-system/components/HarWaterfall.svelte';
  import MetricCardGroup from '@corridora/design-system/components/MetricCardGroup.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import Tabs from '@corridora/design-system/components/Tabs.svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import type { Metric, Tone } from '@corridora/design-system/types.ts';
  import ReportMetrics from './report/ReportMetrics.svelte';
  import TelescopeTraceOverlay from '../../../src/lib/host/TelescopeTraceOverlay.svelte';
  import { telescopeTraceResource } from '../../../src/lib/host/telescope-trace.ts';
  import TelescopeInsights from '../../../src/lib/host/TelescopeInsights.svelte';
  import ReportSummary from './report/ReportSummary.svelte';
  import ReportMedia from './report/ReportMedia.svelte';
  import ReportResources from './report/ReportResources.svelte';
  import ReportBottlenecks from './report/ReportBottlenecks.svelte';
  import ReportConsole from './report/ReportConsole.svelte';
  import ReportConfiguration from './report/ReportConfiguration.svelte';
  import { artifactUrl, captureFor, loadReportArtifacts, safePageUrl, safeArtifactUrl } from './report/data.ts';
  import { sampleReportArtifacts } from './report/fixtures.ts';
  import type { ReportArtifacts } from './report/types.ts';
  import { bytes, dateTime, downloadFile, milliseconds, reportTabs, statusTone } from './model.ts';
  import type { TelescopeResult } from './model.ts';
  import { canAccessTelescopeConfiguration, projectTelescopeResult } from '../../../src/lib/host/telescope-result-access.ts';
  import { capturedLocation, capturedTraceHref, sampleResultEnvironment, storageReceipt } from './report/runtime.ts';

  let {
    result: suppliedResult, resultsHref = '/cbt/results', resultsLabel = 'Back to all results',
    traceHref = null, configurationRestricted = false, browserLocal = false,
  }: {
    result: TelescopeResult; resultsHref?: string; resultsLabel?: string; traceHref?: string | null;
    configurationRestricted?: boolean; browserLocal?: boolean;
  } = $props();
  const isSystemAdmin = $derived(canAccessTelescopeConfiguration(page.data.session) && !configurationRestricted);
  const environment = $derived(sampleResultEnvironment(suppliedResult));
  const result = $derived(projectTelescopeResult({ ...environment, ...suppliedResult,
    locationDetails: suppliedResult.locationDetails ? { ...environment.locationDetails, ...suppliedResult.locationDetails } : environment.locationDetails,
    runtime: suppliedResult.runtime ?? environment.runtime, storage: browserLocal ? undefined : suppliedResult.storage ?? environment.storage }, isSystemAdmin));
  const runtimeResult = $derived(result);
  const location = $derived(capturedLocation(runtimeResult));
  const associatedTrace = $derived(result.traceId && /^(?!0{32}$)[a-f0-9]{32}$/i.test(result.traceId) ? result.traceId : null);
  const receipt = $derived(storageReceipt(runtimeResult));
  const uploadReady = $derived(browserLocal || !suppliedResult.storage || storageReceipt(suppliedResult).verified);
  let descriptionExpanded = $state(false);
  let loaded = $state<{ key: string; artifacts: ReportArtifacts } | null>(null);
  let loading = $state(false);
  let loadError = $state('');
  let liveRating = $state<{ resultId: string; value: string } | null>(null);
  let ratingTimedOut = $state(false);
  const rating = $derived(liveRating?.resultId === result.id ? liveRating.value
    : result.contentRating ?? (result.ratingEnabled ? 'unknown' : 'safe'));
  const requestedStep = $derived(page.url.searchParams.get('step'));
  const loadKey = $derived(JSON.stringify([result.id, requestedStep, isSystemAdmin, result.artifactSource]));
  const aliases: Record<string, string> = { 'all-metrics': 'metrics', 'filmstrip-video': 'filmstrip', config: 'configuration' };
  const activeTab = $derived.by(() => {
    const requested = page.url.searchParams.get('tab') ?? 'summary';
    const id = aliases[requested] ?? requested;
    return reportTabs.some(tab => tab.id === id) ? id : 'summary';
  });
  const tabPrefix = $derived(`telescope-report-${encodeURIComponent(result.id)}`);
  const sample = $derived(result.sample === true);
  const blocked = $derived(result.ratingEnabled === true && rating !== 'safe');
  const indexedSummary = $derived(!requestedStep && !result.artifacts?.scenario && !result.artifactSource?.files.includes('scenario.json') ? result.summary : undefined);
  const needsReportArtifacts = $derived((activeTab !== 'summary' && activeTab !== 'insights') || (activeTab === 'summary' && !indexedSummary));
  const showingArtifactFeedback = $derived(needsReportArtifacts && (loading || !!loadError));
  const localArtifacts = $derived(result.artifacts ?? (sample && !result.artifactSource ? sampleReportArtifacts(result) : {}));
  const indexedMedia = $derived.by(() => {
    const source = result.artifactSource;
    const screenshot = source?.files.find(file => /^screenshot\.(?:png|jpe?g|webp)$/i.test(file));
    return { screenshot: result.screenshot ?? (source && screenshot ? artifactUrl(source.baseUrl, screenshot) : null) };
  });
  const artifacts = $derived(result.artifactSource
    ? !needsReportArtifacts ? indexedMedia : loaded?.key === loadKey ? loaded.artifacts : {}
    : localArtifacts);
  const capture = $derived(captureFor(result, artifacts, requestedStep, isSystemAdmin));
  const safeUrl = $derived(safePageUrl(capture.url));
  const browserVersion = $derived(capture.har?.log.browser?.version ?? capture.rootHar?.log.browser?.version ?? result.browserVersion);
  const browserIcon = $derived.by(() => {
    const browser = result.browser.toLowerCase();
    return browser.includes('firefox') ? 'firefox.png' : browser.includes('safari') || browser === 'webkit' ? 'webkit.png'
      : browser.includes('edge') ? 'msedge.png' : browser.includes('chrome') || browser === 'chromium' || browser === 'canary' ? 'chrome.png' : null;
  });
  const summary = $derived.by(() => {
    const metrics = capture.metrics;
    const nav = metrics?.navigationTiming;
    const last = metrics?.largestContentfulPaint?.at(-1);
    const lcp = last ? last.renderTime && last.renderTime > 0 ? last.renderTime : last.startTime : undefined;
    const cls = metrics?.layoutShifts ? metrics.layoutShifts.filter(shift => !shift.hadRecentInput).reduce((total, shift) => total + shift.value, 0) : undefined;
    const fcp = metrics?.paintTiming?.find(entry => entry.name === 'first-contentful-paint')?.startTime;
    const response = nav?.firstInterimResponseStart && nav.firstInterimResponseStart > 0 ? nav.firstInterimResponseStart : nav?.responseStart;
    const ttfb = response === undefined ? undefined : response - (nav?.fetchStart ?? 0);
    const metric = (label: string, value: number | undefined, good?: number, poor?: number, unit = 'ms', description = ''): Metric => {
      const measured = value !== undefined && Number.isFinite(value) && value >= 0;
      const tone: Tone = !measured || good === undefined || poor === undefined ? 'neutral' : value <= good ? 'good' : value <= poor ? 'warning' : 'critical';
      return { label, value: !measured ? 'Unavailable' : unit === 'score' ? value.toFixed(3) : unit === 'bytes' ? bytes(value) : milliseconds(value),
        tone, description, statusLabel: !measured ? undefined : tone === 'good' ? 'Good' : tone === 'warning' ? 'Needs improvement' : tone === 'critical' ? 'Poor' : undefined };
    };
    return { core: [metric('LCP', lcp, 2500, 4000, 'ms', 'Final settled Largest Contentful Paint candidate. Good at 2.5 s or less.'),
      metric('CLS', cls, 0.1, 0.25, 'score', 'Sum of shifts without recent input, matching Cross Browser Test (CBT)’s captured-shift approximation. Good at 0.1 or less.')],
      performance: [metric('FCP', fcp, 1800, 3000), metric('TTFB', ttfb, 800, 1800), metric('Transfer Size', nav?.transferSize, undefined, undefined, 'bytes', 'Transferred bytes for the main document.'),
        metric('Page Load Time', nav?.duration)] };
  });

  $effect(() => { result.id; result.contentRating; ratingTimedOut = false; });
  $effect(() => {
    if (!result.ratingEnabled || !['unknown', 'in_progress'].includes(rating)) return;
    const url = safeArtifactUrl(result.artifactSource?.ratingUrl ?? (!sample ? `/api/tests/${encodeURIComponent(result.id)}/rating` : null));
    if (!url) return;
    const controller = new AbortController();
    let busy = false;
    const started = Date.now();
    async function refreshRating() {
      if (busy || controller.signal.aborted) return;
      if (Date.now() - started >= 120_000) { ratingTimedOut = true; clearInterval(interval); return; }
      busy = true;
      try {
        const response = await fetch(url!, { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' });
        if (response.ok) {
          const data = await response.json() as { content_rating?: string; contentRating?: string; rating?: string };
          const next = data.content_rating ?? data.contentRating ?? data.rating;
          if (!controller.signal.aborted && ['safe', 'unsafe'].includes(next ?? '')) liveRating = { resultId: result.id, value: next! };
        }
      } catch { /* Keep artifacts hidden until a definitive rating arrives or times out. */ }
      finally { busy = false; }
    }
    const interval = setInterval(() => { void refreshRating(); }, 2000);
    void refreshRating();
    return () => { controller.abort(); clearInterval(interval); };
  });
  $effect(() => {
    const key = loadKey;
    if (!result.artifactSource || blocked || !uploadReady || !needsReportArtifacts || untrack(() => loaded?.key === key)) {
      loading = false; loadError = ''; return;
    }
    const controller = new AbortController();
    loading = true; loadError = '';
    void loadReportArtifacts(result, requestedStep, controller.signal, isSystemAdmin).then(value => {
      if (!controller.signal.aborted) loaded = { key, artifacts: value };
    }).catch(error => {
      if (!controller.signal.aborted) loadError = (error as Error).message;
    }).finally(() => { if (!controller.signal.aborted) loading = false; });
    return () => controller.abort();
  });

  function selectTab(tab: string) {
    const url = new URL(page.url);
    if (tab === 'summary') url.searchParams.delete('tab'); else url.searchParams.set('tab', tab);
    void goto(url.pathname + url.search, { noScroll: true, keepFocus: true });
  }
  function stepHref(id: string) {
    const url = new URL(page.url); url.searchParams.set('step', id); return url.pathname + url.search;
  }
</script>

<div class="report-flow">
  <ButtonGroup label="Result navigation" compact align="start"><a href={resultsHref}>{resultsLabel}</a></ButtonGroup>
  {#if blocked}
    <Panel title={rating === 'unsafe' ? 'This result cannot be displayed' : ratingTimedOut ? 'Rating timed out' : 'Rating in progress'}>
      <p role="status">{rating === 'unsafe' ? 'The content was rated unsafe by the content filter. Captured artifacts are hidden.' : ratingTimedOut ? 'Content rating could not be completed. Refresh to try again.' : 'Content rating is running. Artifacts remain hidden until the rating completes.'}</p>
      {#if ratingTimedOut}<ButtonGroup label="Rating actions" align="start"><a href={page.url.pathname + page.url.search} data-sveltekit-reload>Refresh result</a></ButtonGroup>{/if}
    </Panel>
  {:else if !uploadReady}
    <Panel title="This result is not ready to view">
      {#snippet actions()}<StatusBadge label={receipt.state} tone={receipt.tone}/>{/snippet}
      <p>Execution completion does not confirm an upload. Captured artifacts remain unavailable until the central R2 library verifies every expected artifact and supplies a matching receipt.</p>
    </Panel>
  {:else}
    {#if browserLocal}<AuthFeedback message="Saved in this browser only. This run has not been uploaded to your account."/>{/if}
    {#if result.description}
      <div class="description"><p class:collapsed={result.description.length > 180 && !descriptionExpanded}>{result.description}</p>
        {#if result.description.length > 180}<ButtonGroup label="Result description" compact align="start"><button type="button" aria-expanded={descriptionExpanded} onclick={() => descriptionExpanded = !descriptionExpanded}>{descriptionExpanded ? 'Less' : 'More'}</button></ButtonGroup>{/if}
      </div>
    {/if}
    {#if sample}<StatusBadge label="Illustrative sample artifacts" tone="info" dot={false}/>{/if}
    {#if !showingArtifactFeedback}
      {#if capture.scenarioError}<AuthFeedback tone="error" message={capture.scenarioError}/>{/if}
      {#if capture.scenario}
        <Panel title={capture.scenario.name ?? 'Scripted journey'}>
          {#snippet actions()}<StatusBadge label={capture.scenario?.status ?? 'unknown'} tone={statusTone(capture.scenario?.status === 'passed' ? 'completed' : capture.scenario?.status ?? 'unknown')}/>{/snippet}
          <p>{capture.scenario.steps.length} steps · {milliseconds(capture.scenario.durationMs)}</p>
          {#if capture.scenario.error}<AuthFeedback tone="error" message={capture.scenario.error}/>{/if}
          <nav aria-label="Measured test steps"><ol class="journey-steps">
            {#each [...capture.scenario.steps].sort((a,b) => a.order - b.order) as step}
              <li class:active-step={step.id === capture.step?.id}>
                <ButtonGroup label={`Step ${step.order + 1}`} compact align="start"><a href={stepHref(step.id)} aria-current={step.id === capture.step?.id ? 'step' : undefined}>{step.order + 1}. {step.name}</a></ButtonGroup>
                <span>{step.kind} · {step.status}{step.durationMs === undefined ? '' : ` · ${milliseconds(step.durationMs)}`}</span>
                {#if step.error}<p class="step-error">{step.error}</p>{/if}
              </li>
            {/each}
          </ol></nav>
        </Panel>
      {/if}
      {#if result.forwarding?.length}<Panel title="Saved on this instance"><ul>{#each result.forwarding as delivery}<li>{delivery.destinationLabel}: {delivery.state}{delivery.error ? ` — ${delivery.error}` : ''}</li>{/each}</ul><a href="/cbt/forwarding">Manage forwarding</a></Panel>{/if}
      {#each capture.warnings as warning}<AuthFeedback message={warning}/>{/each}
    {/if}
    {#if !capture.scenarioError}
        <Tabs tabs={reportTabs} value={activeTab} label="Performance report" onchange={selectTab} idPrefix={tabPrefix} externalPanels/>
        {#key capture.step?.id ?? 'root'}
          {#each reportTabs as tab (tab.id)}
            <div class="report-flow tab-body" id={`${tabPrefix}-panel-${encodeURIComponent(tab.id)}`}
              role="tabpanel" aria-labelledby={`${tabPrefix}-tab-${encodeURIComponent(tab.id)}`}
              tabindex="0" hidden={activeTab !== tab.id} style:display={activeTab === tab.id ? 'grid' : 'none'}>
              {#if showingArtifactFeedback}
                {#if activeTab === tab.id}
                  {#if loading}<Panel title="Loading result artifacts"><p role="status">Loading the saved capture for this selection…</p></Panel>
                  {:else}<AuthFeedback tone="error" message={loadError}/>{/if}
                {/if}
              {:else if tab.id === 'summary'}
                {#if indexedSummary}<ReportSummary summary={indexedSummary}/>
                {:else if capture.step?.kind === 'interaction'}<ReportMetrics {capture} detailed={false}/>
                {:else if capture.metrics}<div class="summary-groups"><Panel title="Core Web Vitals"><MetricCardGroup metrics={summary.core} label="Core Web Vitals" showChart={false}/></Panel><Panel title="Performance Metrics"><MetricCardGroup metrics={summary.performance} label="Performance diagnostics" showChart={false}/></Panel></div>
                {:else}<Panel title="Metrics unavailable"><p>No metrics artifact is available for this capture.</p></Panel>{/if}
                <Panel title="Test information and screenshot">
                  <div class="report-overview">
                    <Panel title="Test information">
                      <dl class="test-information">
                        <div><dt>Test Date</dt><dd>{dateTime(result.capturedAt)}</dd></div>
                        <div><dt>Browser</dt><dd class="browser">{#if browserIcon}<img src={`/img/browsers/${browserIcon}`} alt="" width="20" height="20"/>{/if}{result.browser} {browserVersion}</dd></div>
                        <div><dt>Test ID</dt><dd>{result.id}</dd></div>
                        <div><dt>URL</dt><dd>{#if safeUrl}<a href={safeUrl} target="_blank" rel="noopener noreferrer">{capture.url}</a>{:else}{capture.url}{/if}</dd></div>
                        <div><dt>Viewport</dt><dd>{result.viewport}</dd></div>
                        <div><dt>Execution location</dt><dd>{location}</dd></div>
                        {#if browserLocal}<div><dt>Result storage</dt><dd><StatusBadge label="Browser only" tone="neutral"/></dd></div>
                        {:else if runtimeResult.storage}<div><dt>Result storage</dt><dd><StatusBadge label={receipt.state} tone={receipt.tone}/></dd></div>{/if}
                        {#if associatedTrace}<div><dt>Associated trace</dt><dd>
                          <TelescopeTraceOverlay traceId={associatedTrace} resource={telescopeTraceResource(result, page.url.searchParams.get('workspace') ?? undefined)}
                            previewSpans={sample ? [{ id: '0123456789abcdef', traceId: associatedTrace, name: 'GET /storefront', service: 'storefront', start: 0, duration: 180, status: 'good', attributes: { 'example.type': 'illustrative' } }] : undefined}/>
                        </dd></div>{/if}
                        {#if capture.step}<div><dt>Measurement scope</dt><dd>{capture.step.kind === 'interaction' ? 'Action interval' : 'Document navigation'}</dd></div>{/if}
                      </dl>
                    </Panel>
                    <Panel title="Screenshot">
                      {#if capture.screenshot}<a href={capture.screenshot} target="_blank" rel="noopener noreferrer" aria-label="Open full screenshot"><img class="screenshot" src={capture.screenshot} alt={`Screenshot of ${capture.url}`} fetchpriority="high"/></a>
                      {:else}<p class="empty-artifact">No screenshot available for this capture.</p>{/if}
                    </Panel>
                  </div>
                </Panel>
              {:else if tab.id === 'insights'}<TelescopeInsights insights={requestedStep ? undefined : result.summary?.insights}/>
              {:else if tab.id === 'metrics'}<ReportMetrics {capture} summary={indexedSummary} detailed/>
              {:else if tab.id === 'waterfall'}
                <Panel title="Network waterfall" subtitle="Inspect each request, connection phase, page milestone, timing, and header.">
                  {#snippet actions()}<ButtonGroup label="Waterfall downloads" compact>{#if capture.downloads.har}<a href={capture.downloads.har} download="pageload.har">Download HAR</a>{:else if capture.har}<button type="button" onclick={() => downloadFile(`${result.id}.har`,JSON.stringify(capture.har,null,2))}>Download HAR</button>{/if}</ButtonGroup>{/snippet}
                  {#if capture.har}<HarWaterfall har={capture.har} label={`Request waterfall for ${capture.step?.name ?? result.name}`}/>{:else}<p class="empty-artifact">HAR data is unavailable for this capture.</p>{/if}
                </Panel>
              {:else if tab.id === 'filmstrip'}<ReportMedia {capture}/>
              {:else if tab.id === 'resources'}<ReportResources {capture}/>
              {:else if tab.id === 'bottlenecks'}<ReportBottlenecks {capture}/>
              {:else if tab.id === 'console'}<ReportConsole {capture}/>
              {:else if tab.id === 'configuration'}<ReportConfiguration {capture} result={runtimeResult} {isSystemAdmin}/>{/if}
            </div>
          {/each}
        {/key}
    {/if}
  {/if}
</div>

<style>
  .report-flow {display:grid;gap:var(--space-4);min-width:0;}
  .tab-body {padding-top:var(--space-4);}
  .report-overview {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);gap:var(--space-4);}
  .summary-groups {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);gap:var(--space-4);}
  p,li,dd {font-size:var(--font-size-control);line-height:var(--line-height-lead);}
  p {margin:0;color:var(--muted);}
  .test-information {display:grid;gap:var(--space-4);margin:0;}
  dt {font-size:var(--font-size-nested);color:var(--muted);margin-bottom:var(--space-1);}
  dd {margin:0;overflow-wrap:anywhere;}
  .browser {display:flex;align-items:center;gap:var(--space-2);}
  .screenshot {display:block;width:100%;height:auto;max-height:26rem;object-fit:contain;object-position:top;background:var(--surface-sunken);}
  .empty-artifact {display:grid;place-items:center;min-height:140px;padding:var(--space-5);text-align:center;color:var(--muted);}
  .journey-steps {display:flex;flex-wrap:wrap;gap:var(--space-3);padding:0;margin:var(--space-4) 0 0;list-style:none;}
  .journey-steps li {display:grid;align-content:start;gap:var(--space-2);flex:1 1 220px;min-width:0;padding:var(--space-3);border:1px solid var(--line);border-radius:var(--radius);}
  .journey-steps span {font-size:var(--font-size-ui);color:var(--muted);}
  .active-step {outline:2px solid var(--link);outline-offset:1px;}
  .step-error {color:var(--danger);overflow-wrap:anywhere;}
  .description {display:grid;gap:var(--space-2);}
  .description p {white-space:pre-wrap;overflow-wrap:anywhere;}
  .collapsed {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
  @media(max-width:900px){.report-overview,.summary-groups{grid-template-columns:minmax(0,1fr);}}
</style>
