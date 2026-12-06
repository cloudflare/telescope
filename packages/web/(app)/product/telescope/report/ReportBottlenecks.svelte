<script lang="ts">
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import InlineDetails from '@corridora/design-system/components/InlineDetails.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import type { TableColumn } from '@corridora/design-system/types.ts';
  import ReportPieChart from './ReportPieChart.svelte';
  import { formatBytes, formatDuration, protocolDistribution, reportResources, resourceDistribution, resourcePhases } from './resource-data.ts';
  import type { ReportResource } from './resource-data.ts';
  import type { ReportCapture } from './types.ts';

  let { capture }: { capture: ReportCapture } = $props();
  const resources = $derived(reportResources(capture));
  const largest = $derived([...resources].sort((a, b) => measured(b.transfer) - measured(a.transfer)).slice(0, 5));
  const longest = $derived([...resources].sort((a, b) => measured(b.duration) - measured(a.duration)).slice(0, 5));
  const blocking = $derived(resources.filter(resource => resource.blocking));
  const countStats = $derived(resourceDistribution(resources, 'count'));
  const transferStats = $derived(resourceDistribution(resources, 'transfer'));
  const decodedStats = $derived(resourceDistribution(resources, 'decoded'));
  const httpStats = $derived(protocolDistribution(capture));
  const columns: TableColumn<ReportResource>[] = [
    { key: 'sequence', label: '#' },
    { key: 'url', label: 'URL', cell: resourceUrl },
    { key: 'type', label: 'Type' },
    { key: 'duration', label: 'Duration', format: value => formatDuration(Number(value)) },
    { key: 'transfer', label: 'Size', format: value => formatBytes(Number(value)) },
  ];
  function measured(value: number): number { return Number.isFinite(value) ? value : -1; }
</script>

{#snippet resourceUrl(_value: unknown, resource: ReportResource)}<span class="bottleneck-url" title={resource.url}>{resource.url}</span>{/snippet}
{#snippet resourceDetails(resource: ReportResource)}
  {@const phases = resourcePhases(resource)}
  <div class="resource-details">
    <Panel title="Timing" variant="nested">
      {#if phases.length}
        <div class="timing-track" role="img" aria-label={`Request timing for ${resource.url}`}>
          {#each phases as phase}
            <span style:left={`${phase.left}%`} style:width={`${phase.width}%`} style:background={phase.color} title={`${phase.label}: ${formatDuration(phase.duration)}`}></span>
          {/each}
        </div>
        <dl class="timing-legend">
          {#each phases as phase}
            <div>
              <dt><span class="timing-swatch" style:background={phase.color} aria-hidden="true"></span>{phase.label}</dt>
              <dd>{formatDuration(phase.duration)}</dd>
            </div>
          {/each}
        </dl>
      {:else}
        <p class="bottleneck-note">Detailed timing phases were not exposed for this resource.</p>
      {/if}
    </Panel>
    <InlineDetails title="Resource details" data={{
      'Full URL': resource.url, Type: resource.type, 'Entry type': resource.raw.entryType, 'Initiator type': resource.raw.initiatorType,
      'Start time': formatDuration(resource.start), Duration: formatDuration(resource.duration), Protocol: resource.protocol,
      Status: resource.status ?? 'Unavailable', 'Render blocking': resource.raw.renderBlockingStatus ?? 'Not reported',
      'Delivery type': resource.raw.deliveryType ?? 'Not reported', 'Transfer size': formatBytes(resource.transfer),
      'Encoded body size': formatBytes(resource.encoded), 'Decoded size': formatBytes(resource.decoded),
      'Content encoding': resource.raw.contentEncoding ?? 'Not reported',
    }}/>
  </div>
{/snippet}

{#if !resources.length}
  <Panel title="Bottlenecks unavailable"><p class="bottleneck-note">Bottlenecks data is unavailable for this capture.</p></Panel>
{:else}
<div class="bottlenecks-flow">
  <p class="bottleneck-note">These views rank captured resource sizes and elapsed durations. Requests can overlap; durations are not additive and do not represent potential savings.</p>
  <div class="ranked-resources">
    <Panel title="Top 5 Largest Files" variant="table">
      <DataTable rows={largest} {columns} label="Top five largest files" rowKey={row => row.id} rowLabel={row => row.url} detail={resourceDetails} showFiltering={false} sortable={false} showPagination={false} emptyLabel="No resource data available."/>
    </Panel>
    <Panel title="Top 5 Longest Requests" variant="table">
      <DataTable rows={longest} {columns} label="Top five longest requests" rowKey={row => row.id} rowLabel={row => row.url} detail={resourceDetails} showFiltering={false} sortable={false} showPagination={false} emptyLabel="No resource data available."/>
    </Panel>
  </div>

  <Panel title="All Blocking Requests" variant="table">
    {#snippet actions()}<StatusBadge label={`${blocking.length} blocking ${blocking.length === 1 ? 'request' : 'requests'}`} tone={blocking.length ? 'warning' : 'neutral'} dot={false}/>{/snippet}
    <DataTable rows={blocking} {columns} label="All render-blocking requests" rowKey={row => row.id} rowLabel={row => row.url} detail={resourceDetails} showFiltering={false} sortable={false} pageSize={25} emptyLabel="No blocking requests found."/>
  </Panel>

  <Panel title="Distribution Charts" variant="subpanels">
    <div class="distribution-layout">
      <Panel title="Count by Content Type" variant="nested"><ReportPieChart title="Count by Content Type" data={countStats} description="Number of requests per content type."/></Panel>
      <Panel title="Transferred by Content Type" variant="nested"><ReportPieChart title="Transferred by Content Type" data={transferStats} format={formatBytes} description="Recorded transfer size per content type."/></Panel>
      <Panel title="Decoded by Content Type" variant="nested"><ReportPieChart title="Decoded by Content Type" data={decodedStats} format={formatBytes} description="Recorded decoded size per content type."/></Panel>
      <Panel title="HTTP Versions" variant="nested"><ReportPieChart title="HTTP Versions" data={httpStats} description="Request count by HTTP protocol version in the captured HAR."/></Panel>
    </div>
    <p class="bottleneck-note">Includes the navigation document when navigation timing is available. Missing sizes are excluded from byte totals; zero sizes remain zero. Use the resource details to inspect timing restrictions and cached responses.</p>
  </Panel>
</div>
{/if}

<style>
  .bottlenecks-flow {display:grid;gap:var(--space-5);min-width:0;}
  .ranked-resources,.distribution-layout {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--space-5);min-width:0;}
  .bottleneck-note {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .bottleneck-url {display:block;overflow-wrap:anywhere;word-break:break-all;}
  .resource-details {display:grid;gap:var(--space-4);min-width:0;}
  .timing-track {position:relative;height:var(--space-6);border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--surface-sunken);overflow:hidden;}
  .timing-track > span {position:absolute;top:0;height:100%;min-width:1px;}
  .timing-legend {display:flex;flex-wrap:wrap;gap:var(--space-4);margin:var(--space-3) 0 0;font-size:var(--font-size-ui);}
  .timing-legend dt {display:flex;align-items:center;gap:var(--space-2);color:var(--muted);}
  .timing-legend dd {margin:var(--space-1) 0 0;font-variant-numeric:tabular-nums;}
  .timing-swatch {width:var(--space-3);height:var(--space-3);border-radius:var(--radius-sm);flex-shrink:0;}
  @media(max-width:1000px) {.ranked-resources {grid-template-columns:1fr;}}
  @media(max-width:650px) {.distribution-layout {grid-template-columns:1fr;}}
</style>
