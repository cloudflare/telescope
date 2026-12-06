<script lang="ts">
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';

  let { checked = $bindable(false), disabled = false }: { checked?: boolean; disabled?: boolean } = $props();
</script>

<CheckboxField label="Make test public" bind:checked {disabled}
  hint="Anyone with the link can view the report’s metrics and captured visuals."/>
