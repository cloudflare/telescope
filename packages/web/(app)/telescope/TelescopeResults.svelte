<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import MetricCardGroup from '@corridora/design-system/components/MetricCardGroup.svelte';
  import InlineDetails from '@corridora/design-system/components/InlineDetails.svelte';
  import TelescopeVital from '../../src/lib/host/TelescopeVital.svelte';
  import { telescopeVitalValues, type TelescopeVitalValues } from '../../src/lib/host/telescope-vitals.ts';
  import { formatTelescopeMetric } from '../../src/lib/host/telescope-summary.ts';
  import type { TableColumn, Tone } from '@corridora/design-system/types.ts';
  import type { TelescopeResult } from './model.ts';
  import { browserOptions, dateTime, historyProvenance, resultHref } from './model.ts';
  import { useTelescope } from './workspace.svelte.ts';

  const workspace = useTelescope();
  type ResultRow = TelescopeResult & TelescopeVitalValues;
  let query = $state('');
  let browser = $state('');
  let source = $state('');
  $effect(() => {
    query = page.url.searchParams.get('q') ?? '';
    browser = page.url.searchParams.get('browser') ?? '';
    source = page.url.searchParams.get('source') ?? '';
  });
  const results = $derived(workspace.results.filter(result => {
    const q = (page.url.searchParams.get('q') ?? '').toLowerCase();
    const selectedBrowser = page.url.searchParams.get('browser');
    const selectedSource = page.url.searchParams.get('source');
    return (!q || `${result.name} ${result.description} ${result.url}`.toLowerCase().includes(q))
      && (!selectedBrowser || result.browser === selectedBrowser) && (!selectedSource || result.source === selectedSource);
  }).map(result => ({ ...result, ...telescopeVitalValues(result.summary, result.metrics) })));
  const columns: TableColumn<ResultRow>[] = [
    { key: 'name', label: 'Test', cell: resultName },
    { key: 'browser', label: 'Browser', format: (_value, result) => `${result.browser} ${result.browserVersion}` },
    { key: 'capturedAt', label: 'Captured', format: value => dateTime(String(value)) },
    { key: 'lcp', label: 'LCP', cell: lcpCell, sortable: false },
    { key: 'cls', label: 'CLS', cell: clsCell, sortable: false },
    { key: 'inp', label: 'INP', cell: inpCell, sortable: false },
    { key: 'source', label: 'Source', format: (value, result) => historyProvenance(result) ?? (value === 'agent' ? 'Remote agent' : 'ZIP upload') },
  ];

  function lcpTone(value: number): Tone {
    if (!Number.isFinite(value)) return 'neutral';
    return value <= 2500 ? 'good' : value <= 4000 ? 'warning' : 'critical';
  }

  function filter(event: SubmitEvent): void {
    event.preventDefault();
    const params = new URLSearchParams(page.url.searchParams);
    for (const [name, value] of [['q', query.trim()], ['browser', browser], ['source', source]]) {
      if (value) params.set(name, value); else params.delete(name);
    }
    void goto(`${page.url.pathname}${params.size ? `?${params}` : ''}`, { noScroll: true });
  }

  function clear(): void {
    query = ''; browser = ''; source = '';
    void goto('/cbt/results', { noScroll: true });
  }
</script>

{#snippet resultName(_value: unknown, result: ResultRow)}
  <div class="test-name"><a href={resultHref(result.id)}>{result.name}</a><span>{result.url}</span></div>
{/snippet}
{#snippet lcpCell(_value: unknown, result: ResultRow)}
  <TelescopeVital metric="lcp" value={result.lcp}/>
{/snippet}
{#snippet clsCell(_value: unknown, result: ResultRow)}
  <TelescopeVital metric="cls" value={result.cls} comparable={result.summary?.definitions.cls !== 'imported-unspecified'}/>
{/snippet}
{#snippet inpCell(_value: unknown, result: ResultRow)}
  <TelescopeVital metric="inp" value={result.inp}/>
{/snippet}

<div class="results-workspace">
  {#if workspace.anonymousResults.length}<p>Runs saved in this browser appear after account results. They stay here unless you choose to sync them during signup.</p>{/if}
  {#if workspace.libraryNotice}<p role="status">{workspace.libraryNotice} Browser history is still available below.</p>{/if}
  <Panel title="Find a result">
    <form onsubmit={filter}>
      <div class="result-filters">
        <TextField label="Search results" type="search" bind:value={query} placeholder="Test name or URL"/>
        <SelectField label="Browser" bind:value={browser} options={[{value:'',label:'All browsers'}, ...browserOptions.map(value => ({value,label:value}))]}/>
        <SelectField label="Source" bind:value={source} options={[{value:'',label:'All sources'},{value:'agent',label:'Remote agent'},{value:'upload',label:'ZIP upload'}]}/>
      </div>
      <div class="filter-actions"><ButtonGroup label="Search results" align="start" compact><button type="submit" data-tone="primary">Apply filters</button><button type="button" onclick={clear}>Clear</button></ButtonGroup></div>
    </form>
  </Panel>

  <div class="result-toolbar"><p aria-live="polite">{results.length} {results.length === 1 ? 'result' : 'results'}<span> · Times in Europe/Amsterdam</span></p>
    <ButtonGroup label="Results layout" compact>
      <button type="button" aria-pressed={workspace.layout === 'list'} data-tone={workspace.layout === 'list' ? 'primary' : undefined} onclick={() => workspace.layout = 'list'}>List</button>
      <button type="button" aria-pressed={workspace.layout === 'grid'} data-tone={workspace.layout === 'grid' ? 'primary' : undefined} onclick={() => workspace.layout = 'grid'}>Grid</button>
    </ButtonGroup>
  </div>

  {#if !results.length}
    <Panel title="No results found"><p>Try another search or upload a Cross Browser Test (CBT) result archive.</p><ButtonGroup label="Empty results actions" align="start"><button type="button" onclick={clear}>Clear filters</button><a href="/cbt/upload">Upload a result</a></ButtonGroup></Panel>
  {:else if workspace.layout === 'list'}
    <Panel title="Test results" variant="table">
      <DataTable rows={results} {columns} label="Saved Cross Browser Test (CBT) results" rowKey={row => row.id} rowHref={row => resultHref(row.id)} pageSize={10} showFiltering={false}>
        {#snippet detail(result)}<InlineDetails title="Capture details" data={{description:result.description,agent:result.agent,viewport:result.viewport,network:result.network,testId:result.id}}/>{/snippet}
      </DataTable>
    </Panel>
  {:else}
    <div class="result-grid">
      {#each results as result (result.id)}
        {@const provenance = historyProvenance(result)}
        <Panel title={result.name}>
          {#snippet actions()}<StatusBadge label={result.browser} tone="neutral" dot={false}/>{/snippet}
          <a class="capture-image" href={resultHref(result.id)} aria-label={`Open ${result.name}`}>
            {#if result.screenshot}<img src={result.screenshot} alt={`Screenshot for ${result.name}`} loading="lazy"/>{:else}<span>No screenshot captured</span>{/if}
          </a>
          <div class="result-meta"><a href={resultHref(result.id)}>{result.url}</a><span>{dateTime(result.capturedAt)}{provenance ? ` · ${provenance}` : ''}</span><p>{result.description}</p></div>
          <MetricCardGroup compact showChart={false} metrics={[
            {label:'LCP',value:formatTelescopeMetric(result.metrics.lcp),tone:lcpTone(result.metrics.lcp)},
            {label:'CLS',value:formatTelescopeMetric(result.metrics.cls, 'score')},
            {label:'Load',value:formatTelescopeMetric(result.metrics.load)},
          ]}/>
          {#snippet footer()}<a href={resultHref(result.id)}>View report</a>{/snippet}
        </Panel>
      {/each}
    </div>
  {/if}
</div>

<style>
  .results-workspace {display:grid;gap:var(--space-5);}
  .result-filters {display:grid;grid-template-columns:minmax(0,2fr) repeat(2,minmax(0,1fr));gap:var(--space-4);}
  .filter-actions {margin-top:var(--space-4);}
  .result-toolbar {display:flex;align-items:center;justify-content:space-between;gap:var(--space-4);}
  .result-toolbar > :global(.button-group) {width:auto;}
  p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .result-grid {display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:var(--space-5);}
  .capture-image {display:flex;align-items:center;justify-content:center;aspect-ratio:16/9;overflow:hidden;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface-sunken);color:var(--muted);font-size:var(--font-size-ui);}
  .capture-image img {display:block;width:100%;height:100%;object-fit:cover;object-position:top;}
  .result-meta {display:grid;gap:var(--space-2);margin:var(--space-4) 0;font-size:var(--font-size-ui);overflow-wrap:anywhere;}
  .result-meta span,.test-name span {color:var(--muted);font-size:var(--font-size-nested);}
  .test-name {display:grid;gap:var(--space-1);overflow-wrap:anywhere;}
  @media(max-width:650px) {.result-filters {grid-template-columns:1fr;}.result-toolbar {flex-wrap:wrap;}.result-toolbar p span {display:none;}}
</style>
