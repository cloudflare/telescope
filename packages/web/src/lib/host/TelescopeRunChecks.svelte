<script lang="ts">
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  import TelescopeAuditOptions from './TelescopeAuditOptions.svelte';
  import TelescopePublicResultField from './TelescopePublicResultField.svelte';

  let { lighthouse = $bindable(false), repeatView = $bindable(false), publicResult = $bindable(false), disabled = false }: {
    lighthouse?: boolean;
    repeatView?: boolean;
    publicResult?: boolean;
    disabled?: boolean;
  } = $props();
</script>

<div class="run-checks">
  <TelescopeAuditOptions bind:checked={lighthouse} {disabled}/>
  <CheckboxField label="Repeat view" bind:checked={repeatView} {disabled}
    hint="Run again with a warm browser cache. Each repeat view uses one additional run unit."/>
  <TelescopePublicResultField bind:checked={publicResult} {disabled}/>
</div>

<style>
  .run-checks { display: grid; gap: var(--space-3); min-width: 0; }
</style>
