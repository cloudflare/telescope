<script lang="ts">
  import { page } from '$app/state';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import TelescopeResults from './TelescopeResults.svelte';
  import TelescopeReport from './TelescopeReport.svelte';
  import TelescopeOperations from './TelescopeOperations.svelte';
  import TelescopeLocal from './TelescopeLocal.svelte';
  import TelescopeManagedRun from './TelescopeManagedRun.svelte';
  import { useTelescope } from './workspace.svelte.ts';

  const workspace = useTelescope();
  const parts = $derived((page.params.path ?? '').split('/'));
  const view = $derived(parts[0]);
  const id = $derived(parts[1] ?? '');
  const result = $derived(workspace.results.find(item => item.id === id));
  const managedRunLocation = $derived(page.data.managedRunLocation === true);
  const selectingLocation = $derived(!page.data.runLocation && view === 'locations' && parts.length === 1);
  const restrictedResult = $derived(result?.ratingEnabled && result.contentRating !== 'safe');
  const title = $derived(view === 'results' ? id ? page.data.localControllerEnabled ? 'Saved capture' : restrictedResult ? `Test ${id}` : result?.name ?? 'Result unavailable' : 'Test Results'
    : selectingLocation || view === 'run' ? 'Run a test' : view === 'agents' ? 'Remote agents' : view === 'upload' ? 'Upload Test Results'
    : view === 'forwarding' ? 'ZIP forwarding' : view === 'runs' ? 'Test run' : 'Page not found');
  const description = $derived(page.data.runLocation ? view === 'run' ? 'Choose a page to measure in a real browser.' : 'Follow your test from scheduling to completion.'
    : page.data.localControllerEnabled ? 'Tests and saved captures remain on this server.' : view === 'results' ? id ? restrictedResult ? 'Content rating must complete before captured content can be displayed.' : result ? '' : 'This result is not in the current sample workspace.' : 'View historical test runs across your browsers and agents.'
    : view === 'run' ? 'Choose a target, browser, and remote agent.' : view === 'agents' ? 'Manage the runners that capture your performance tests.'
    : view === 'upload' ? 'Bring a result archive from the Cross Browser Test (CBT) CLI.' : view === 'forwarding' ? 'Follow delivery of the original uploaded ZIP to your team archive.'
    : view === 'runs' ? 'Follow execution, delivery, and stored results.' : 'Choose a page from the Cross Browser Test (CBT) navigation.');
  const retryHref = $derived.by(() => { const url = new URL(page.url); url.searchParams.delete('_state'); return url.pathname + url.search; });
  const empty = $derived(page.url.searchParams.get('_state') === 'empty');
  const unavailable = $derived(page.url.searchParams.get('_state') === 'error');
</script>

<svelte:head><title>{title} — Cross Browser Test (CBT) — Corridora</title></svelte:head>
<header class="page-heading"><div><p class="eyebrow">Cross Browser Test (CBT) / {view === 'runs' ? 'Runs' : view === 'results' && id ? 'Results' : 'Workspace'}</p><h1>{title}</h1>{#if !selectingLocation}<p>{description}</p>{/if}</div>
  {#if view === 'results' && !id}<ButtonGroup label="Create a result" compact>{#if !page.data.localControllerEnabled}<a href="/cbt/upload">Upload</a>{/if}<a href={page.data.runTestHref} data-tone="signal">Run a test</a></ButtonGroup>{/if}
</header>

{#if page.data.localControllerEnabled && view === 'results' && id && workspace.isBrowserResult(id) && result}
  <TelescopeReport {result}/>
{:else if page.data.localControllerEnabled && view === 'results' && id && workspace.libraryResults.some(item => item.id === id) && result}
  <TelescopeReport {result}/>
{:else if managedRunLocation}
  {#key `${view}/${id}`}<TelescopeManagedRun {id}/>{/key}
{:else if selectingLocation}
  <Panel title="Select location">
    <ButtonGroup label="Available test location" align="start">
      <a href="/cbt/run" data-tone="primary">{page.data.localControllerEnabled ? 'This server' : 'Preview location'}</a>
    </ButtonGroup>
  </Panel>
{:else if page.data.localControllerEnabled}
  {#key `${view}/${id}`}<TelescopeLocal {view} {id}/>{/key}
{:else if unavailable}
  <Panel title="Cross Browser Test (CBT) data is unavailable"><p role="alert">The preview is showing an unavailable resource state. Your current changes are retained.</p><ButtonGroup label="Unavailable state actions" align="start"><a href={retryHref}>Try again</a><a href="/cbt">Cross Browser Test (CBT) home</a></ButtonGroup></Panel>
{:else if empty && !['run','upload'].includes(view)}
  <Panel title="No Cross Browser Test (CBT) data yet"><p>This preview is showing the empty resource state.</p><ButtonGroup label="Empty workspace actions" align="start"><a href={page.data.runTestHref} data-tone="signal">Run your first test</a><a href="/cbt/upload">Upload a result</a><a href={retryHref}>Show sample data</a></ButtonGroup></Panel>
{:else if view === 'results' && !id && parts.length === 1}
  <TelescopeResults/>
{:else if view === 'results' && id && parts.length === 2}
  {#if result}{#key result.id}<TelescopeReport {result}/>{/key}
  {:else}<Panel title="Result not found"><p>This result may have been cleared when the sample workspace reset. Open one of the saved sample results.</p><ButtonGroup label="Find a result" align="start"><a href="/cbt/results">Back to results</a></ButtonGroup></Panel>{/if}
{:else if ['run','agents','upload','forwarding'].includes(view) && parts.length === 1}
  {#key view}<TelescopeOperations view={view as 'run' | 'agents' | 'upload' | 'forwarding'}/>{/key}
{:else if view === 'runs' && id && parts.length === 2}
  {#key id}<TelescopeOperations view="job" jobId={id}/>{/key}
{:else}
  <Panel title="Page not found"><p>The requested Cross Browser Test (CBT) page does not exist.</p><ButtonGroup label="Page recovery" align="start"><a href="/cbt">Cross Browser Test (CBT) home</a></ButtonGroup></Panel>
{/if}

<style>
  .page-heading {display:flex;justify-content:space-between;align-items:center;gap:var(--space-5);margin-bottom:var(--space-6);padding:var(--space-5) var(--space-6);border:1px solid color-mix(in srgb,var(--dashboard-blue) 25%,var(--line));border-left:3px solid var(--dashboard-accent);border-radius:var(--radius-lg);background:var(--dashboard-blue-wash);box-shadow:inset 0 2px 0 var(--dashboard-accent-edge);}
  .page-heading > div {min-width:0;}
  .page-heading > :global(.button-group) {width:auto;flex-shrink:0;}
  h1 {margin:var(--space-2) 0;font-family:var(--font-display);font-size:var(--font-size-page-title);line-height:var(--line-height-title);font-weight:var(--display-weight);overflow-wrap:anywhere;}
  p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .eyebrow {font-family:var(--font-mono);font-size:var(--font-size-meta);color:var(--link);}
  @media(max-width:650px) {.page-heading {align-items:flex-start;flex-direction:column;padding:var(--space-4);}}
</style>
