<script lang="ts">
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  let { checked = $bindable(false), disabled = false }: { checked?: boolean; disabled?: boolean } = $props();
</script>
<CheckboxField label="Run Lighthouse audit" bind:checked disabled={disabled}
  hint="One additional run unit per submitted test group. Audits the starting page separately in Chromium with a desktop preset and simulated throttling."/>
