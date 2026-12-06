<script lang="ts">
  import NumberField from '@corridora/design-system/components/NumberField.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';

  let { value = $bindable<number | undefined>(1), disabled = false, available = true, max = 100 }: {
    value?: number;
    disabled?: boolean;
    available?: boolean;
    max?: number;
  } = $props();
</script>

<Panel title="CPU slowdown" variant="nested">
  {#if available}
    <NumberField label="CPU slowdown (emulated)" bind:value min={1} {max} step="any" unit="×" {disabled}
      hint="1 uses normal CPU speed. 2 uses 1/2 normal CPU speed."/>
  {:else}
    <p>CPU slowdown is unavailable for this browser.</p>
    {#if value !== undefined && value > 1}<p>The selected {value}× slowdown requires Chromium.</p>
      <button type="button" {disabled} onclick={() => value = 1}>Use normal CPU speed</button>{/if}
  {/if}
</Panel>

<style>
  p { margin: 0; color: var(--muted); }
</style>
