<script lang="ts">
  import SubPanel from '@corridora/design-system/components/SubPanel.svelte';
  let { charge, count = 1, workspaceName = 'Personal', error = '' }: {
    charge: { tests: number; repeatViews: number; navigations: number; audits?: number; total: number };
    count?: number;
    workspaceName?: string;
    error?: string;
  } = $props();
  const totalRuns = $derived(charge.total * count);
  let expanded = $state(false);
  $effect(() => { if (error) expanded = true; });
</script>

<SubPanel title={`Run count breakdown (${totalRuns} ${totalRuns === 1 ? 'run' : 'runs'})`} collapsible bind:expanded subtitle={`When queued, the test reserves these units from the daily and monthly limits for ${workspaceName}, even if a step fails or is skipped.`}>
  {#if error}<p role="status">{error}</p>
  {:else}
    <dl class="charge-breakdown" aria-live="polite">
      <div><dt>Tests</dt><dd>{charge.tests * count}</dd></div>
      <div><dt>Repeat views</dt><dd>{charge.repeatViews * count}</dd></div>
      <div><dt>Scripted navigations</dt><dd>{charge.navigations * count}</dd></div>
      <div><dt>Lighthouse audits</dt><dd>{(charge.audits ?? 0) * count}</dd></div>
      <div><dt>Total run units</dt><dd>{totalRuns}</dd></div>
    </dl>
  {/if}
</SubPanel>

<style>
  .charge-breakdown { display: grid; gap: var(--space-3); margin: 0; }
  .charge-breakdown div { display: flex; justify-content: space-between; gap: var(--space-4); align-items: baseline; }
  .charge-breakdown dd { margin: 0; font-weight: 600; }
  p { margin: var(--space-4) 0 0; color: var(--muted); line-height: var(--line-height-lead); }
  p:first-child { margin-top: 0; }
</style>
