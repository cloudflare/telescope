<script lang="ts">
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import type { TableColumn } from '@corridora/design-system/types.ts';
  import type { TelescopeCustomMetricValue } from './telescope-custom-metrics.ts';
  let { values = [] }: { values?: TelescopeCustomMetricValue[] } = $props();
  const columns: TableColumn<TelescopeCustomMetricValue>[] = [
    { key: 'name', label: 'Metric' },
    { key: 'value', label: 'Value', format: (value, row) => row.status === 'null' ? 'null' : row.status === 'success'
      ? typeof value === 'string' ? value : JSON.stringify(value) ?? 'Unavailable' : row.status },
    { key: 'unit', label: 'Unit', format: value => String(value || 'Unspecified') },
    { key: 'scope', label: 'Scope' },
    { key: 'view', label: 'View', format: value => String(value || 'Unknown') },
    { key: 'run', label: 'Run', format: value => String(value ?? 'Unknown') },
    { key: 'revision', label: 'Revision', format: value => String(value ?? 'Unknown') },
    { key: 'source', label: 'Source' },
    { key: 'reason', label: 'Status detail', format: value => String(value || '—') },
  ];
</script>

{#if values.length}
  <Panel title="Custom metrics" variant="table">
    <p>Collected after native measurements. Values retain their definition, scope and source; they do not receive Core Web Vitals ratings.</p>
    <DataTable rows={values} {columns} rowKey={row => `${row.step ?? ''}/${row.id}`} label="Custom metric results"
      showFiltering={false} showPagination={false} sortable={false} expandable={false}/>
  </Panel>
{/if}

<style>p { color: var(--muted); margin: 0 0 var(--space-3); }</style>
