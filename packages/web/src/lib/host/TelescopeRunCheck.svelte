<script lang="ts">
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  import Tooltip from '@corridora/design-system/components/Tooltip.svelte';

  let { label, hint, checked = $bindable(false), disabled = false }: {
    label: string;
    hint: string;
    checked?: boolean;
    disabled?: boolean;
  } = $props();
</script>

<div class="run-check">
  <CheckboxField {label} bind:checked {disabled}/>
  <sup class="check-help"><Tooltip content={hint} label={`About ${label}`}/></sup>
</div>

<style>
  .run-check { display: flex; align-items: center; gap: var(--space-1); min-width: 0; }
  .check-help { align-self: flex-start; font-size: inherit; line-height: 1; }
  .check-help :global(.cx-tooltip) { top: -0.4em; vertical-align: super; }
</style>
