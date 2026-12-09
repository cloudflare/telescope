<script lang="ts">
  import TelescopeRunCheck from './TelescopeRunCheck.svelte';

  let { checked = $bindable(false), disabled = false }: { checked?: boolean; disabled?: boolean } = $props();
</script>

<TelescopeRunCheck label="Make test public" bind:checked {disabled}
  hint="Anyone with the link can view the report’s metrics and captured visuals."/>
