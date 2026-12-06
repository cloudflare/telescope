<script lang="ts">
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import Combobox from '@corridora/design-system/components/Combobox.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import FilterList, { type ActiveFilter } from '@corridora/design-system/components/FilterList.svelte';
  import FormField from '@corridora/design-system/components/FormField.svelte';
  import InlineDetails from '@corridora/design-system/components/InlineDetails.svelte';
  import MetricCardGroup from '@corridora/design-system/components/MetricCardGroup.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import type { TableColumn } from '@corridora/design-system/types.ts';
  import ReportPieChart from './ReportPieChart.svelte';
  import { chartData, formatBytes, formatDuration, reportResources, resourceBreakdown, resourceColor, resourcePhases } from './resource-data.ts';
  import type { ReportResource, ResourceBreakdown } from './resource-data.ts';
  import type { ReportCapture } from './types.ts';

  let { capture }: { capture: ReportCapture } = $props();
  const uid = $props.id();
  const emptyEntries = { type: '', status: '', domain: '', protocol: '' };
  type FacetKey = keyof typeof emptyEntries;
  const emptyFacets: Record<FacetKey, string[]> = { type: [], status: [], domain: [], protocol: [] };
  let requestEntry = $state('');
  let searches = $state<{ value: string; normalized: string | null }[]>([]);
  let blocking = $state('');
  let selection = $state({ ...emptyFacets });
  let facetEntries = $state({ ...emptyEntries });
  let expandedRows = $state<string[]>([]);
  const resources = $derived(reportResources(capture));
  const requestsByUrl = $derived(new Map(resources.map(resource => [resource.url, resource])));
  const requestOptions = $derived.by(() => {
    const selected = new Set(searches.filter(term => term.normalized === null).map(term => term.value));
    return Array.from(requestsByUrl.values())
      .filter(resource => !selected.has(resource.url))
      .map(resource => ({
        value: resource.url,
        label: resource.url,
        searchText: `${resource.type} ${resource.domain} ${resource.protocol}`,
      }));
  });
  const blockingOptions = [
    { value: '', label: 'All requests' },
    { value: 'blocking', label: 'Blocking only' },
  ];
  const groups = $derived(resourceBreakdown(resources));
  const transferred = $derived(resources.filter(resource => Number.isFinite(resource.transfer)));
  const decoded = $derived(resources.filter(resource => Number.isFinite(resource.decoded)));
  const facets = $derived([
    { key: 'type', label: 'File Type', placeholder: 'Choose types', options: facetOptions(resources.map(resource => resource.type)) },
    { key: 'status', label: 'Status', placeholder: 'Choose statuses', options: facetOptions(resources.map(resourceStatus), status => status === 'unknown' ? 'Unavailable' : status) },
    { key: 'domain', label: 'Domain', placeholder: 'Choose domains', options: facetOptions(resources.map(resource => resource.domain)) },
    { key: 'protocol', label: 'Protocol', placeholder: 'Choose protocols', options: facetOptions(resources.map(resource => resource.protocol)) },
  ] as const);
  const activeFilters = $derived.by((): ActiveFilter[] => {
    const filters: ActiveFilter[] = [];
    if (searches.length) filters.push({ key: 'request', label: 'Request', value: searches[0].value, values: searches.map(term => term.value) });
    if (blocking) filters.push({ key: 'blocking', label: 'Blocking', value: 'Yes' });
    for (const facet of facets) {
      const values = selection[facet.key].map(value => facet.options.find(option => option.value === value)?.label ?? value);
      if (values.length) filters.push({ key: facet.key, label: facet.label, value: values[0], values });
    }
    return filters;
  });
  const filtered = $derived(resources.filter(resource =>
    matchesSearch(resource) &&
    (!blocking || resource.blocking) &&
    (!selection.type.length || selection.type.includes(resource.type)) &&
    (!selection.status.length || selection.status.includes(resourceStatus(resource))) &&
    (!selection.domain.length || selection.domain.includes(resource.domain)) &&
    (!selection.protocol.length || selection.protocol.includes(resource.protocol))));
  const breakdownCharts = [
    { metric: 'count', title: 'Request Count', format: String },
    { metric: 'transfer', title: 'Transfer Size', format: formatBytes },
    { metric: 'decoded', title: 'Decoded Size', format: formatBytes },
  ] as const;
  const columns: TableColumn<ReportResource>[] = [
    { key: 'sequence', label: '#' },
    { key: 'url', label: 'URL', cell: urlCell },
    { key: 'status', label: 'Status', format: value => value === null ? 'Unavailable' : String(value) },
    { key: 'type', label: 'Type', cell: typeCell },
    { key: 'transfer', label: 'Transfer size', format: value => formatBytes(Number(value)) },
    { key: 'duration', label: 'Duration', format: value => formatDuration(Number(value)) },
  ];
  const breakdownColumns: TableColumn<ResourceBreakdown>[] = [
    { key: 'type', label: 'Type' },
    { key: 'count', label: 'Count' },
    { key: 'transfer', label: 'Transferred', format: (_value, row) => row.transferMeasured ? formatBytes(row.transfer) : 'Unavailable' },
    { key: 'decoded', label: 'Decoded', format: (_value, row) => row.decodedMeasured ? formatBytes(row.decoded) : 'Unavailable' },
  ];

  function resourceStatus(resource: ReportResource): string {
    return resource.status === null ? 'unknown' : String(resource.status);
  }

  function facetOptions(values: string[], label = (value: string) => value) {
    return [...new Set(values)].sort().map(value => ({ value, label: label(value) }));
  }

  function matchesSearch(resource: ReportResource): boolean {
    if (!searches.length) return true;
    const text = `${resource.url} ${resource.type} ${resource.domain} ${resource.protocol}`.toLowerCase();
    return searches.some(term => term.normalized === null ? resource.url === term.value : text.includes(term.normalized));
  }

  function addSearch(value: string): void {
    requestEntry = '';
    if (!value) return;
    const normalized = requestsByUrl.has(value) ? null : value.toLowerCase();
    if (!searches.some(term => normalized === null ? term.value === value : term.normalized === normalized))
      searches = [...searches, { value, normalized }];
  }

  function addFacet(key: FacetKey, value: string): void {
    facetEntries[key] = '';
    if (value && !selection[key].includes(value)) selection[key] = [...selection[key], value];
  }

  function removeFilter(key: string): void {
    if (key === 'request') searches = [];
    else if (key === 'blocking') blocking = '';
    else {
      const facet = facets.find(facet => facet.key === key);
      if (facet) selection[facet.key] = [];
    }
  }

  function clearFilters(): void {
    requestEntry = '';
    searches = [];
    blocking = '';
    selection = { ...emptyFacets };
    facetEntries = { ...emptyEntries };
    expandedRows = [];
  }
</script>

{#snippet urlCell(_value: unknown, resource: ReportResource)}
  <div class="resource-url" title={resource.url}>{#if resource.blocking}<StatusBadge label="Blocking" tone="critical" dot={false}/>{/if}<span>{resource.url}</span></div>
{/snippet}
{#snippet typeCell(_value: unknown, resource: ReportResource)}
  <span class="resource-type"><span class="type-swatch" style:background={resourceColor(resource.type)}></span>{resource.type}</span>
{/snippet}

{#if !capture.resources.length && !capture.metrics?.navigationTiming}
  <Panel title="Resources unavailable"><p class="capture-note">Resource timing data is unavailable for this capture.</p></Panel>
{:else}
<div class="resources-flow">
  <Panel title="Resources Summary">
    <MetricCardGroup showChart={false} metrics={[
      { label: 'Total Resources', value: String(resources.length) },
      { label: 'Blocking', value: String(resources.filter(resource => resource.blocking).length), tone: resources.some(resource => resource.blocking) ? 'warning' : 'neutral' },
      { label: 'Transfer Size', value: transferred.length ? formatBytes(transferred.reduce((sum, resource) => sum + resource.transfer, 0)) : 'Unavailable' },
      { label: 'Decoded Size', value: decoded.length ? formatBytes(decoded.reduce((sum, resource) => sum + resource.decoded, 0)) : 'Unavailable' },
    ]}/>
    <p class="capture-note">{capture.metrics?.navigationTiming ? 'Includes the navigation document and captured subresources.' : 'Navigation timing was not captured; only recorded subresources are included.'} {transferred.length} of {resources.length} resources report transfer size. A recorded zero can indicate a cached response or timing restrictions.</p>
  </Panel>

  <Panel title="File Type Breakdown">
    <div class="breakdown-layout">
      <DataTable rows={groups} columns={breakdownColumns} label="Resource file type breakdown" rowKey={row => row.type} expandable={false} showPagination={false} showFiltering={false} sortable={false} emptyLabel="No resource types captured."/>
      <div class="breakdown-charts">
        {#each breakdownCharts as { metric, title, format } (metric)}
          <Panel {title} variant="nested">
            <ReportPieChart {title} {format} data={chartData(groups.map(group => ({ label: group.type, value: group[metric] })))}/>
          </Panel>
        {/each}
      </div>
    </div>
  </Panel>

  <Panel title="Filters">
    <div class="resource-filter-pills">
      <FilterList filters={activeFilters} label="Active resource filters" emptyLabel="No filters" onRemove={removeFilter}/>
    </div>
    <div class="resource-filter-intro">
      <Combobox label="Search by request" placeholder="URL, type, domain, or protocol" listLabel="Captured request suggestions"
        emptyLabel="No captured requests" bind:value={requestEntry} options={requestOptions} allowCustom limit={20}
        exactMatch={(option, query) => option.value === query.trim()} onchange={addSearch}/>
      <Combobox label="Render Blocking" options={blockingOptions} bind:value={blocking}/>
    </div>
    <div class="resource-filters">
      {#each facets as facet (facet.key)}
        {@const id = `${uid}-${facet.key}`}
        <FormField {id} label={facet.label}>
          <Combobox {id} label={facet.label} showLabel={false} placeholder={facet.placeholder} bind:value={facetEntries[facet.key]}
            options={facet.options.map(option => ({ ...option, disabled: selection[facet.key].includes(option.value) }))}
            onchange={value => addFacet(facet.key, value)}/>
        </FormField>
      {/each}
    </div>
    <ButtonGroup label="Resource filter actions" align="start" compact><button type="button" onclick={clearFilters}>Clear Filters</button></ButtonGroup>
  </Panel>

  <Panel title="Resources" variant="table">
    <p class="capture-note" aria-live="polite">{filtered.length} of {resources.length} resources match. Expand a request for timing phases, sizes, and captured headers.</p>
    <DataTable rows={filtered} {columns} rowKey={row => row.id} rowLabel={row => row.url} label="Captured resource requests" bind:expandedRowKeys={expandedRows}
      showFiltering={false} sortable={false} pageSize={25} emptyLabel={resources.length ? 'No resources match these filters.' : 'No resource timing data was captured.'}>
      {#snippet detail(resource)}
        {@const phases = resourcePhases(resource)}
        <div class="resource-detail-flow">
          <Panel title="Timing" variant="nested">
            {#if phases.length}<div class="timing-track" role="img" aria-label={`Request timing for ${resource.url}`}>{#each phases as phase}<span style:left={`${phase.left}%`} style:width={`${phase.width}%`} style:background={phase.color} title={`${phase.label}: ${formatDuration(phase.duration)}`}></span>{/each}</div>
              <dl class="timing-legend">{#each phases as phase}<div><dt><span class="type-swatch" style:background={phase.color}></span>{phase.label}</dt><dd>{formatDuration(phase.duration)}</dd></div>{/each}</dl>
            {:else}<p class="capture-note">Detailed timing phases were not exposed for this resource.</p>{/if}
          </Panel>
          <Panel title="Server Timings" variant="nested">
            {#if resource.raw.serverTiming && resource.raw.serverTiming.length}
              <MetricCardGroup showChart={false} metrics={resource.raw.serverTiming.map((entry,index) => ({label: entry.name, value: String(entry.duration), statusLabel: entry.description ?? undefined, id: String(index)}))}/>
            {:else}
            <p class="capture-note">No server timing data was captured for this resource.</p>
            {/if}
          </Panel>
          {#if resource.har}
            <div class="headers-layout">
              <Panel title="Request Headers" variant="nested"><DataTable rows={resource.har.request.headers.map((header,index) => ({...header,id:String(index)}))} rowKey={row => row.id} columns={[{key:'name',label:'Name'},{key:'value',label:'Value'}]} label="Resource request headers" showFiltering={false} sortable={false} showPagination={false} expandable={false} emptyLabel="No request headers captured."/></Panel>
              <Panel title="Response Headers" variant="nested"><DataTable rows={resource.har.response.headers.map((header,index) => ({...header,id:String(index)}))} rowKey={row => row.id} columns={[{key:'name',label:'Name'},{key:'value',label:'Value'}]} label="Resource response headers" showFiltering={false} sortable={false} showPagination={false} expandable={false} emptyLabel="No response headers captured."/></Panel>
            </div>
          {:else}<p class="capture-note">No matching HAR request is available for headers.</p>{/if}
          <InlineDetails title="Resource details" data={{'Full URL':resource.url,'Entry type':resource.raw.entryType,'Initiator type':resource.raw.initiatorType,'Start Time':formatDuration(resource.start),Duration:formatDuration(resource.duration),Protocol:resource.protocol,Status:resource.status ?? 'Unavailable','Render blocking':resource.raw.renderBlockingStatus ?? 'Not reported','Delivery type':resource.raw.deliveryType ?? 'Not reported','Transfer Size':formatBytes(resource.transfer),'Encoded Body Size':formatBytes(resource.encoded),'Decoded Size':formatBytes(resource.decoded),'Content encoding':resource.raw.contentEncoding ?? 'Not reported'}}/>
          <InlineDetails title="Raw resource timing" data={{fetchStart:resource.raw.fetchStart,workerStart:resource.raw.workerStart,domainLookupStart:resource.raw.domainLookupStart,domainLookupEnd:resource.raw.domainLookupEnd,connectStart:resource.raw.connectStart,secureConnectionStart:resource.raw.secureConnectionStart,connectEnd:resource.raw.connectEnd,requestStart:resource.raw.requestStart,responseStart:resource.raw.responseStart,responseEnd:resource.raw.responseEnd}}/>
        </div>
      {/snippet}
    </DataTable>
  </Panel>
</div>
{/if}

<style>
  .resources-flow,.resource-detail-flow {display:grid;gap:var(--space-5);min-width:0;}
  .capture-note {margin:var(--space-3) 0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .breakdown-layout {display:grid;gap:var(--space-5);min-width:0;}
  .breakdown-charts {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:var(--space-4);align-items:start;}
  .resource-filter-pills {min-width:0;}
  .resource-filter-pills :global(.filter-list) {
    block-size:calc(var(--control-height-compact) + var(--space-3));
    flex-wrap:nowrap;
    overflow-x:auto;
    scrollbar-width:thin;
  }
  .resource-filter-pills :global(.filter-pills) {flex:none;flex-wrap:nowrap;}
  .resource-filter-pills :global(.filter-pill) {flex:none;white-space:nowrap;}
  .resource-filter-intro {display:flex;align-items:end;gap:var(--space-5);flex-wrap:wrap;margin-bottom:var(--space-4);}
  .resource-filter-intro > :global(:first-child) {flex:1;min-width:min(100%,300px);}
  .resource-filter-intro > :global(:last-child) {flex:0 0 min(100%,14rem);}
  .resource-filters {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-4);margin-bottom:var(--space-4);}
  .resource-url {display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-2);min-width:0;overflow-wrap:anywhere;}
  .resource-url > span {word-break:break-all;}
  .resource-type {display:inline-flex;align-items:center;gap:var(--space-2);}
  .type-swatch {display:inline-block;width:var(--space-3);height:var(--space-3);border-radius:var(--radius-sm);flex-shrink:0;}
  .timing-track {position:relative;height:var(--space-6);border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--surface-sunken);overflow:hidden;}
  .timing-track > span {position:absolute;top:0;height:100%;min-width:1px;}
  .timing-legend {display:flex;gap:var(--space-4);flex-wrap:wrap;margin:var(--space-3) 0;font-size:var(--font-size-ui);}
  .timing-legend dt {display:flex;align-items:center;gap:var(--space-2);color:var(--muted);}
  .timing-legend dd {margin:var(--space-1) 0 0;font-variant-numeric:tabular-nums;}
  .headers-layout {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-4);}
  @media(max-width:1000px) {.resource-filters {grid-template-columns:repeat(2,minmax(0,1fr));}}
  @media(max-width:600px) {.resource-filters,.headers-layout {grid-template-columns:1fr;}.resource-filter-intro {align-items:start;}}
</style>
