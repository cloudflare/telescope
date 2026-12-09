<script lang="ts">
  import Tooltip from '@corridora/design-system/components/Tooltip.svelte';
  type QuotaWindow = { limit: string | null; used: number; resetsAt: string };
  let { quota, loading = false, error = '', onretry }: {
    quota?: { daily: QuotaWindow; monthly: QuotaWindow };
    loading?: boolean;
    error?: string;
    onretry?: () => void;
  } = $props();

  function remaining(window: QuotaWindow): string {
    if (window.limit === null) return 'Unlimited';
    const balance = BigInt(window.limit) - BigInt(window.used);
    return (balance > 0n ? balance : 0n).toLocaleString();
  }
</script>

<div class="allowance" role="status" aria-label="Tests remaining" aria-live="polite" aria-busy={loading}>
  <dl>
    <div><dt>Tests remaining today <Tooltip content="Balances are run units shared by UI and API tests in this workspace." label="About Tests remaining today"/></dt><dd>{quota ? remaining(quota.daily) : '—'}</dd></div>
    <div><dt>Tests remaining this month <Tooltip content="Balances are run units shared by UI and API tests in this workspace." label="About Tests remaining this month"/></dt><dd>{quota ? remaining(quota.monthly) : '—'}</dd></div>
  </dl>
  {#if loading && !quota}<p>Loading your run allowance…</p>{:else if error}<p>{error}</p>{/if}
  {#if error && onretry}<button type="button" class="btn-secondary btn-sm" onclick={onretry}>Refresh allowance</button>{/if}
</div>

<style>
  .allowance { display: grid; gap: var(--space-2); min-width: 0; }
  dl { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-6); margin: 0; }
  dl div { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-2); }
  dt { display: inline-flex; align-items: center; gap: var(--space-2); }
  dd { margin: 0; font-weight: 600; }
  p { margin: 0; color: var(--muted); font-size: var(--font-size-meta); line-height: var(--line-height-lead); }
  button { justify-self: start; }
</style>
