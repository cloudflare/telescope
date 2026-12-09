<script lang="ts">
  import TelescopeRunCheck from './TelescopeRunCheck.svelte';
  let { checked = $bindable(false), disabled = false }: { checked?: boolean; disabled?: boolean } = $props();
</script>
<TelescopeRunCheck label="Run Lighthouse audit" bind:checked {disabled}
  hint="One additional run unit per submitted test group. Audits the starting page separately in Chromium with a desktop preset and simulated throttling."/>
