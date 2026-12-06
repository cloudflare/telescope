<script lang="ts">
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import SubPanel from '@corridora/design-system/components/SubPanel.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import type { TableColumn } from '@corridora/design-system/types.ts';
  import type { TelescopeResult } from '../model.ts';
  import { locationRuntimeRows, storageReceipt } from './runtime.ts';

  let { result, isSystemAdmin = false, section = 'location' }: { result: TelescopeResult; isSystemAdmin?: boolean; section?: 'location' | 'details' } = $props();
  const snapshot = $derived(locationRuntimeRows(result, isSystemAdmin));
  const receipt = $derived(storageReceipt(result));
  const resources: TableColumn<{ label: string; requested: string; applied: string }>[] = [
    { key: 'label', label: 'Resource' }, { key: 'requested', label: 'Requested' }, { key: 'applied', label: 'Applied at execution' },
  ];
</script>

<div class="runtime-flow">
  {#if section === 'location'}
  <Panel title="Location" subtitle="Location details saved with this test.">
    {#if result.sample}<p class="runtime-note">Illustrative location details for this design preview.</p>{/if}
    <dl class="runtime-values">{#each snapshot.location as row (row.label)}<div><dt>{row.label}</dt><dd>{row.value}</dd></div>{/each}</dl>
  </Panel>
  {:else if isSystemAdmin}
  <SubPanel title="Container and browser software" subtitle="Container software and resource limits describe this capture. Missing snapshot fields remain unavailable.">
    <dl class="runtime-values">{#each snapshot.software as row (row.label)}<div><dt>{row.label}</dt><dd>{row.value}</dd></div>{/each}</dl>
  </SubPanel>
  <SubPanel title="Execution resource limits">
    <DataTable rows={snapshot.resources} columns={resources} label="Requested and applied container resource limits" rowKey={row => row.label}
      recordsScope="all" showFiltering={false} showPagination={false} expandable={false}/>
    {#snippet footer()}<p class="runtime-note">Requested settings are separate from limits observed at execution. Unlimited, unavailable, and zero limits have distinct meanings.</p>{/snippet}
  </SubPanel>
  <SubPanel title="Throttling and runtime observations" subtitle="Real limits constrain execution resources; browser emulation approximates selected conditions. Observations identify their measurement scope.">
    <dl class="runtime-values">{#each snapshot.execution as row (row.label)}<div><dt>{row.label}</dt><dd>{row.value}</dd></div>{/each}</dl>
  </SubPanel>
  <SubPanel title="R2 upload and local cleanup">
    {#snippet actions()}<StatusBadge label={receipt.state} tone={receipt.tone}/>{/snippet}
    {#if receipt.rows.length}<dl class="runtime-values">{#each receipt.rows as row (row.label)}<div><dt>{row.label}</dt><dd>{row.value}</dd></div>{/each}</dl>
    {:else}<p class="runtime-note">A storage receipt was not supplied with this result. Local deletion must not be inferred from execution completion.</p>{/if}
    <p class="runtime-note">Local artifacts become eligible for deletion only after a matching receipt confirms that every expected artifact is stored and verified in Cloudflare R2.</p>
  </SubPanel>
  {/if}
</div>

<style>
  .runtime-flow {display:grid;gap:var(--space-4);min-width:0;}
  .runtime-values {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:var(--space-5);margin:0;}
  .runtime-values > div {min-width:0;}
  dt {margin-bottom:var(--space-1);color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-ui);}
  dd {margin:0;color:var(--ink);font-size:var(--font-size-control);line-height:var(--line-height-control);overflow-wrap:anywhere;white-space:pre-wrap;}
  .runtime-note {margin:var(--space-3) 0;color:var(--muted);font-size:var(--font-size-control);line-height:var(--line-height-lead);}
</style>
