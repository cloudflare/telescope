<script lang="ts">
  import TelescopeVital from './TelescopeVital.svelte';
  import type { TelescopeCaptureSummary } from './telescope-summary.ts';

  let { summary, legacy, rated = false }: { summary?: TelescopeCaptureSummary; legacy?: number | null; rated?: boolean } = $props();
</script>

<TelescopeVital metric="lcp" value={summary ? summary.metrics.lcp : legacy} {rated}/>
