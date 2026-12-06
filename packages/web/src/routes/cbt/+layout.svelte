<script lang="ts">
  import TelescopeShell from '../../../(app)/telescope/TelescopeShell.svelte';

  let { children } = $props();
</script>

<TelescopeShell>{@render children()}</TelescopeShell>
