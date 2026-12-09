<script lang="ts">
  import FormField from '@corridora/design-system/components/FormField.svelte';
  let { value = $bindable(''), disabled = false }: { value?: string; disabled?: boolean } = $props();
  const id = $props.id();
</script>
<FormField hintDisplay="tooltip" {id} label="Additional URLs for bulk testing"
  hint="One HTTP(S) URL per line. Each uses the settings above. A batch supports up to 20 total runs, including repetitions. The complete batch is accepted together.">
  <textarea {id} bind:value {disabled} rows="4" maxlength="40960" aria-describedby={`${id}-hint`}></textarea>
</FormField>
