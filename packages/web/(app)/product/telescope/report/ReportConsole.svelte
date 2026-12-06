<script lang="ts">
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import InlineDetails from '@corridora/design-system/components/InlineDetails.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import type { TableColumn, Tone } from '@corridora/design-system/types.ts';
  import type { ReportCapture } from './types.ts';

  interface ConsoleRow {
    id: string;
    sequence: number;
    severity: string;
    type: string;
    message: string;
    url: string;
    line: number | null;
    column: number | null;
  }
  const severities = [
    { value: 'error', label: 'Error' },
    { value: 'warning', label: 'Warning' },
    { value: 'info', label: 'Info / Log' },
    { value: 'debug', label: 'Debug' },
    { value: 'other', label: 'Other' },
  ];
  let { capture }: { capture: ReportCapture } = $props();
  let selected = $state<string[]>([]);
  let query = $state('');
  const rows = $derived<ConsoleRow[]>(capture.console.map((message, index) => ({
    id: String(index), sequence: index + 1, severity: severity(message.type), type: message.type || 'unknown', message: message.text,
    url: message.location?.url ?? '', line: Number.isFinite(message.location?.lineNumber) ? message.location.lineNumber : null,
    column: Number.isFinite(message.location?.columnNumber) ? message.location.columnNumber : null,
  })));
  const counts = $derived(Object.fromEntries(severities.map(item => [item.value, rows.filter(row => row.severity === item.value).length])));
  const filtered = $derived(rows.filter(row => (!selected.length || selected.includes(row.severity)) &&
    (!query.trim() || `${row.message} ${row.type} ${row.url} ${row.line ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))));
  const columns: TableColumn<ConsoleRow>[] = [
    { key: 'sequence', label: '#' },
    { key: 'type', label: 'Severity', cell: severityCell },
    { key: 'message', label: 'Message', cell: messageCell },
    { key: 'line', label: 'Line', format: value => typeof value === 'number' && value >= 0 ? String(value) : '—' },
    { key: 'url', label: 'Source', cell: locationCell },
  ];
  function severity(type: string): string {
    return ({ error: 'error', warning: 'warning', warn: 'warning', info: 'info', log: 'info', debug: 'debug' } as Record<string, string>)[type.toLowerCase()] ?? 'other';
  }
  function tone(value: string): Tone {
    return value === 'error' ? 'critical' : value === 'warning' ? 'warning' : value === 'debug' ? 'info' : 'neutral';
  }
  function toggle(value: string): void {
    selected = value === 'all' ? [] : selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value];
  }
  function structured(value: string): unknown {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed !== null && typeof parsed === 'object' ? parsed : null;
    } catch { return null; }
  }
</script>

{#snippet severityCell(_value: unknown, row: ConsoleRow)}<StatusBadge label={row.type} tone={tone(row.severity)} dot={false}/>{/snippet}
{#snippet messageCell(_value: unknown, row: ConsoleRow)}<span class="message-preview" title={row.message}>{row.message}</span>{/snippet}
{#snippet locationCell(_value: unknown, row: ConsoleRow)}<span class="console-source" title={row.url}>{row.url || 'Not captured'}{row.line !== null ? `:${row.line}` : ''}{row.column !== null ? `:${row.column}` : ''}</span>{/snippet}

<Panel title="Browser Console" variant="table">
  <div class="console-toolbar">
    <ButtonGroup class="severity-legend" label="Filter console messages by severity" align="start" compact>
      <button type="button" aria-pressed={!selected.length} data-tone={!selected.length ? 'primary' : undefined} onclick={() => toggle('all')}>All ({rows.length})</button>
      {#each severities as item (item.value)}
        {@const pressed = selected.includes(item.value)}
        <button type="button" aria-pressed={pressed} data-tone={pressed ? 'primary' : undefined} onclick={() => toggle(item.value)}>
          <span class="severity-marker" data-severity={tone(item.value)} aria-hidden="true"></span>
          {item.label} ({counts[item.value] ?? 0})
        </button>
      {/each}
    </ButtonGroup>
    <div class="console-search"><TextField label="Search console" type="search" bind:value={query} placeholder="Message, type, URL, or line"/><ButtonGroup label="Clear console filters" compact><button type="button" onclick={() => { query = ''; selected = []; }}>Clear filters</button></ButtonGroup></div>
    <p class="console-note" aria-live="polite">{filtered.length} of {rows.length} messages match. Choose multiple severities to combine them. Source line and column numbers are shown as captured.</p>
  </div>
  <DataTable rows={filtered} {columns} label="Captured browser console messages" rowKey={row => row.id} rowLabel={row => `${row.type}: ${row.message}`} showFiltering={false} sortable={false} pageSize={25}
    emptyLabel={rows.length ? 'No console messages match these filters.' : 'No console messages for this test.'}>
    {#snippet detail(row)}
      <div class="console-detail">
        <Panel title="Full Message" variant="nested"><pre class="full-message">{row.message}</pre></Panel>
        <InlineDetails title="Console record" data={{Type:row.type,Severity:row.severity,'Source URL':row.url || 'Not captured',Line:row.line ?? 'Not captured',Column:row.column ?? 'Not captured'}}/>
        {#if structured(row.message)}<InlineDetails title="Structured message" data={{Message:structured(row.message)}}/>{/if}
      </div>
    {/snippet}
  </DataTable>
</Panel>

<style>
  .console-toolbar,.console-detail {display:grid;gap:var(--space-4);min-width:0;}
  .console-toolbar {padding:var(--space-4);}
  .severity-marker {width:var(--space-2);height:var(--space-2);border-radius:50%;background:var(--muted);flex-shrink:0;}
  .severity-marker[data-severity='critical'] {background:var(--theme-danger);}
  .severity-marker[data-severity='warning'] {background:var(--theme-warning);}
  .severity-marker[data-severity='info'] {background:var(--info-ink);}
  .console-search {display:flex;align-items:end;gap:var(--space-4);flex-wrap:wrap;}
  .console-search > :global(.form-field) {flex:1;min-width:min(100%,300px);}
  .console-search > :global(.button-group) {width:auto;}
  .console-note {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .message-preview {display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;}
  .console-source {display:block;overflow-wrap:anywhere;word-break:break-all;font-size:var(--font-size-nested);}
  .full-message {margin:0;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font-family:var(--font-mono);font-size:var(--font-size-ui);line-height:var(--line-height-lead);color:var(--ink);}
</style>
