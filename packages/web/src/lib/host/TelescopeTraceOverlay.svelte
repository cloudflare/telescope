<script lang="ts">
  import ExpandableOverlay from '@corridora/design-system/components/ExpandableOverlay.svelte';
  import TraceExplorer from '../contracts/components/TraceExplorer.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import type { Span } from '@corridora/design-system/types.ts';
  import { telescopeTraceSpans } from './telescope-trace.ts';
  let { traceId, resource, previewSpans }: { traceId: string; resource: string | null; previewSpans?: Span[] } = $props();
  let open = $state(false);
  let loading = $state(false);
  let error = $state('');
  let spans = $state<Span[]>([]);
  let partial = $state(false);
  let selectedSpanId = $state('');
  let refresh = $state(0);
  const selected = $derived(spans.find(span => span.id === selectedSpanId));
  $effect(() => {
    const current = { open, traceId, resource, refresh };
    spans = []; selectedSpanId = ''; error = ''; partial = false;
    if (!current.open) { loading = false; return; }
    if (previewSpans) { spans = previewSpans; return; }
    if (!resource || !resource.startsWith('/api/cbt/') || resource.includes('..')) { error = 'This result has no accessible trace association.'; return; }
    const controller = new AbortController();
    loading = true;
    async function load() {
      try {
        const response = await fetch(current.resource!, { credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) });
        if (!response.ok) throw new Error([401, 403].includes(response.status) ? 'Your account does not have access to this application trace.'
          : [404, 410].includes(response.status) ? 'This trace is unavailable or its retention period has ended.' : 'The associated trace could not be loaded.');
        if (!response.body) throw new Error('The trace response is empty.');
        const reader = response.body.getReader(); const decoder = new TextDecoder(); let body = ''; let size = 0;
        try { for (;;) { const { value, done } = await reader.read(); if (done) break;
          size += value.length; if (size > 4 * 1024 * 1024) { await reader.cancel(); throw new Error('The trace exceeds the overlay size limit.'); }
          body += decoder.decode(value, { stream: true }); } } finally { reader.releaseLock(); }
        const result = telescopeTraceSpans(JSON.parse(body + decoder.decode()), current.traceId);
        if (!controller.signal.aborted) { spans = result.spans; partial = result.partial; }
      } catch (cause) { if (!controller.signal.aborted) error = cause instanceof Error ? cause.message : 'The trace could not be loaded.'; }
      finally { if (!controller.signal.aborted) loading = false; }
    }
    void load();
    return () => controller.abort();
  });
</script>

<svelte:window onfocus={() => { if (open) refresh++; }}/>
<ExpandableOverlay label="View associated trace" title="Associated application trace" bind:open modal panelClass="expandable-overlay--wide">
  <div class="trace-content">
    <p><code>{traceId}</code></p>
    {#if previewSpans}<p>Illustrative trace for this design preview.</p>{/if}
    {#if loading}<p role="status">Loading the authorized application trace…</p>
    {:else if error}<AuthFeedback message={error} tone="error"/><ButtonGroup label="Retry associated trace" align="start" compact><button type="button" onclick={() => refresh++}>Try again</button></ButtonGroup>
    {:else if !spans.length}<p>No spans are available for this trace.</p>
    {:else}
      {#if partial}<p role="status">Partial trace: some spans or parent relationships are unavailable.</p>{/if}
      <TraceExplorer {spans} {selectedSpanId} onSelect={span => selectedSpanId = span.id}/>
      {#if selected}<Panel title={`Span · ${selected.name}`} variant="nested"><pre>{JSON.stringify({ attributes: selected.attributes, resourceAttributes: selected.resourceAttributes }, null, 2)}</pre></Panel>{/if}
    {/if}
  </div>
</ExpandableOverlay>

<style>
  .trace-content { display: grid; gap: var(--space-4); min-width: 0; }
  p { color: var(--muted); margin: 0; overflow-wrap: anywhere; }
  pre { max-height: 24rem; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
