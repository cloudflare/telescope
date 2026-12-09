<script lang="ts">
  import NumberField from '@corridora/design-system/components/NumberField.svelte';

  let { value = $bindable<number | undefined>(1), disabled = false, available = true, max = 100 }: {
    value?: number;
    disabled?: boolean;
    available?: boolean;
    max?: number;
  } = $props();
</script>

{#if available}
  <NumberField hintDisplay="tooltip" label="CPU slowdown" bind:value min={1} {max} step="any" unit="×" {disabled}
    hint="1 uses normal CPU speed. 2 uses 1/2 normal CPU speed."/>
{:else}
  <p>CPU slowdown is unavailable for this browser.</p>
  {#if value !== undefined && value > 1}<p>The selected {value}× slowdown requires Chromium.</p>
    <button type="button" {disabled} onclick={() => value = 1}>Use normal CPU speed</button>{/if}
{/if}

<style>
  p { margin: 0; color: var(--muted); }
</style>
