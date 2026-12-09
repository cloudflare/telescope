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
  <Tooltip content={hint} label={`About ${label}`}/>
</div>

<style>
  .run-check { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
</style>
