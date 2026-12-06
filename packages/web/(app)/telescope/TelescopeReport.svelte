<script lang="ts">
  import SharedTelescopeReport from '../product/telescope/TelescopeReport.svelte';
  import type { TelescopeResult } from './model.ts';
  import { useTelescope } from './workspace.svelte.ts';
  let { result }: { result: TelescopeResult } = $props();
  const workspace = useTelescope();
</script>

<SharedTelescopeReport {result} browserLocal={workspace.isBrowserResult(result.id)}/>
