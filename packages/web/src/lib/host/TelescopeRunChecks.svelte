<script lang="ts">
  import TelescopeRunCheck from './TelescopeRunCheck.svelte';
  import TelescopeAuditOptions from './TelescopeAuditOptions.svelte';
  import TelescopePublicResultField from './TelescopePublicResultField.svelte';

  let { lighthouse = $bindable(false), repeatView = $bindable(false), publicResult = $bindable(false), disabled = false }: {
    lighthouse?: boolean;
    repeatView?: boolean;
    publicResult?: boolean;
    disabled?: boolean;
  } = $props();
</script>

<fieldset class="run-checks">
  <legend>Extra</legend>
  <div class="checks">
    <TelescopeAuditOptions bind:checked={lighthouse} {disabled}/>
    <TelescopeRunCheck label="Repeat view" bind:checked={repeatView} {disabled}
      hint="Run again with a warm browser cache. Each repeat view uses one additional run unit."/>
    <TelescopePublicResultField bind:checked={publicResult} {disabled}/>
  </div>
</fieldset>

<style>
  .run-checks { min-width: 0; margin: 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius); }
  legend { padding-inline: var(--space-1); color: var(--ink); font-size: var(--font-size-ui); font-weight: 600; }
  .checks { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) var(--space-5); }
</style>
