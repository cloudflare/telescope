<script lang="ts">
  import CbtPlans from '../../../../(app)/product/marketing/CbtPlans.svelte';
  import type { PageProps } from './$types';
  let { data }: PageProps = $props();
</script>

<CbtPlans {data}/>
