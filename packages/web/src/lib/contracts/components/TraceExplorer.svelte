<script lang="ts">
import type { Span, TableColumn } from "@corridora/design-system/types.ts";
import DataTable from "@corridora/design-system/components/DataTable.svelte";
import Filter from "@corridora/design-system/components/Filter.svelte";
import FilterList from "@corridora/design-system/components/FilterList.svelte";
import TraceWaterfall from '@corridora/design-system/components/TraceWaterfall.svelte';
import Tabs from '@corridora/design-system/components/Tabs.svelte';
let { spans, selectedSpanId, onSelect }: { spans: Span[]; selectedSpanId?:string; onSelect?:(span:Span)=>void } = $props();
let query = $state(""),
  service = $state("all");
let view = $state('waterfall');
const services = $derived([...new Set(spans.map((span) => span.service))]);
const filtered = $derived(
  spans
    .filter(
      (span) =>
        (service === "all" || span.service === service) &&
        `${span.name} ${span.id} ${span.service}`.toLowerCase().includes(query.toLowerCase()),
    )
    .map((span) => ({ ...span })),
);
const activeFilters = $derived([
  ...(query ? [{ key: 'query', label: 'Search', value: query }] : []),
  ...(service !== 'all' ? [{ key: 'service', label: 'Service', value: service }] : []),
]);
const columns: TableColumn<(typeof filtered)[number]>[] = [
  { key: "name", label: "Span" },
  { key: "service", label: "Service" },
  { key: "duration", label: "Duration", format: (value) => `${Number(value).toFixed(2)}ms` },
  { key: "status", label: "Status" },
];
</script>

<div class="trace-filters" role="group" aria-label="Trace filters">
  <Filter inputType="search" label="Search spans" showLabel={false} bind:value={query}
    placeholder="Search spans, IDs, services"/>
  <Filter type="combobox" label="Filter trace service" showLabel={false} bind:value={service}
    options={[{ value: "all", label: "All services" }, ...services.map(value => ({ value, label: value }))]}/>
  <span class="span-count">{filtered.length} spans</span>
</div>
{#if activeFilters.length}
  <FilterList filters={activeFilters} onRemove={key => { if (key === 'query') query = ''; else service = 'all'; }}
    onClear={() => { query = ''; service = 'all'; }}/>
{/if}
<Tabs tabs={[{ id: 'waterfall', label: 'Waterfall' }, { id: 'table', label: 'Table' }]} bind:value={view} label="Trace display">
{#snippet panel(tab)}
{#if tab.id === 'waterfall'}
  <TraceWaterfall spans={filtered} referenceSpans={spans} {selectedSpanId} {onSelect}/>
{:else}
<DataTable
  rows={filtered}
  {columns}
  rowKey={(span) => span.id}
  rowLabel={(span) => span.name}
  showControls={false}
  selectedRowKey={selectedSpanId}
  onRowSelect={onSelect}
  showDetailsAction
/>
{/if}
{/snippet}
</Tabs>

<style>
  .trace-filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    min-width: 0;
    margin-bottom: 12px;
  }
  .span-count {
    color: var(--muted);
    font-size: var(--font-size-meta, 11px);
  }
</style>
