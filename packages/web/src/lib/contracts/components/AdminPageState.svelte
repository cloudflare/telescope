<script lang="ts">
  import type { AdminResourceStatus } from '../../host/admin-data.ts';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import {useRequestActivity,WAIT_FOR_DATA} from '../../host/request-activity.svelte.ts';
  const activity=useRequestActivity();
  let { status, message = '', partial = false, loading = false, onRetry, retryHref, statusCode = 200 }: {
    status: AdminResourceStatus; message?: string; partial?: boolean; loading?: boolean;
    onRetry?: () => void; retryHref?: string; statusCode?: number;
  } = $props();
  const defaults: Record<AdminResourceStatus, string> = {
    ready: '', empty: 'No records match the selected filters.', 'needs-organization': 'Select an organization to continue.',
    forbidden: 'You do not have access to these records.', 'not-found': 'This record could not be found.', unavailable: 'These records are temporarily unavailable.',
  };
</script>
<div class="admin-page-state" aria-busy={loading}>
  {#if loading}<p role="status">Loading records…</p>
  {:else if status !== 'ready' || partial}
    <AuthFeedback message={message || (partial ? 'Partial results. Some records may be missing.' : defaults[status])}
      tone={status === 'forbidden' || status === 'unavailable' ? 'error' : 'info'}/>
    {#if status === 'needs-organization'}<a href="/tenants">Select organization</a>
    {:else if status === 'forbidden' && statusCode === 401}<a href="/login">Sign in again</a>
    {:else if status === 'unavailable' || partial}
      {#if onRetry}<button type="button" data-backend-control disabled={!!activity?.busy} title={activity?.busy?WAIT_FOR_DATA:undefined} class="btn-secondary" onclick={()=>{if(!activity?.busy)onRetry?.();}}>Retry</button>
      {:else if retryHref}<a href={retryHref} data-sveltekit-reload>Retry</a>{/if}
    {/if}
  {/if}
</div>
<style>
  .admin-page-state { display: grid; justify-items: start; gap: var(--space-2); }
  .admin-page-state:empty { display: none; }
  p { color: var(--muted); font-size: var(--font-size-ui); }
  /* Brand empty state: informational states render as a dashed, centred panel. */
  .admin-page-state:has(> :global(.auth-feedback.info)) {
    justify-items: center;
    padding: var(--empty-padding);
    border: 1px dashed var(--empty-border);
    border-radius: var(--radius-lg);
    text-align: center;
  }
  .admin-page-state > :global(.auth-feedback.info) {
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
  }
</style>
