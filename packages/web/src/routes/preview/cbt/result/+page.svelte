<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import TelescopeReport from '../../../../../(app)/telescope/TelescopeReport.svelte';
  import TelescopeShell from '../../../../../(app)/telescope/TelescopeShell.svelte';
  import { seedResults } from '../../../../../(app)/telescope/model.ts';
  import { sampleReportArtifacts } from '../../../../../(app)/telescope/report/fixtures.ts';

  const baseResult = seedResults()[0];
  const example = $derived(page.url.searchParams.get('example') ?? 'page');
  const result = $derived({ ...baseResult, artifacts: example === 'missing' ? {} : sampleReportArtifacts(baseResult, example === 'journey') });
  function chooseExample(value: string) {
    const url = new URL(page.url);
    url.searchParams.set('example', value); url.searchParams.delete('step');
    void goto(url.pathname + url.search, {noScroll:true});
  }
</script>

<svelte:head>
  <title>Test run result — Telescope — Corridora</title>
  <meta name="description" content="A single completed Telescope test run with metrics, waterfall, resources, and capture details."/>
  <meta name="robots" content="noindex, nofollow"/>
</svelte:head>

<TelescopeShell>
  <header class="result-heading">
    <div>
      <p class="eyebrow">Telescope / Test run result</p>
      <h1>{result.name}</h1>
      <div class="result-status"><StatusBadge label="Completed" tone="good" dot={false}/><span>One sample test run · {result.url}</span></div>
    </div>
    <ButtonGroup label="Result page navigation" compact><a href="/preview">All Telescope pages</a></ButtonGroup>
  </header>
  <ButtonGroup label="Result examples" align="start" compact>
    <button type="button" aria-pressed={example === 'page'} onclick={() => chooseExample('page')}>Page load</button>
    <button type="button" aria-pressed={example === 'journey'} onclick={() => chooseExample('journey')}>Scripted journey</button>
    <button type="button" aria-pressed={example === 'missing'} onclick={() => chooseExample('missing')}>Missing artifacts</button>
  </ButtonGroup>
  <TelescopeReport {result}/>
</TelescopeShell>

<style>
  .result-heading {display:flex;align-items:center;justify-content:space-between;gap:var(--space-5);margin-bottom:var(--space-6);padding:var(--space-5) var(--space-6);border:1px solid color-mix(in srgb,var(--dashboard-blue) 25%,var(--line));border-left:3px solid var(--dashboard-accent);border-radius:var(--radius-lg);background:var(--dashboard-blue-wash);}
  .result-heading > div {min-width:0;}
  .result-heading > :global(.button-group) {width:auto;flex-shrink:0;}
  h1 {margin:var(--space-2) 0;font-family:var(--font-display);font-size:var(--font-size-page-title);line-height:var(--line-height-title);font-weight:var(--display-weight);overflow-wrap:anywhere;}
  p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .eyebrow {font-family:var(--font-mono);font-size:var(--font-size-meta);color:var(--link);}
  .result-status {display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-3);margin-top:var(--space-4);color:var(--muted);font-size:var(--font-size-ui);overflow-wrap:anywhere;}
  @media(max-width:650px) {.result-heading {align-items:flex-start;flex-direction:column;padding:var(--space-4);}}
</style>
