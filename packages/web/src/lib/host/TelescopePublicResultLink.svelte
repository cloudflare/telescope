<script lang="ts">
  import TextField from '@corridora/design-system/components/TextField.svelte';

  let { href }: { href: string } = $props();
</script>

<TextField label="Public report link" type="url" value={href} readonly copyable/>
