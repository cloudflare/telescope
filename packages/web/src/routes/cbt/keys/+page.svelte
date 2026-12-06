<script lang="ts">
  import ApiKeysPage from '../../../../(app)/product/account/ApiKeysPage.svelte';
  import type { PageProps } from './$types';
  let { data, form }: PageProps = $props();
</script>

<h1>API keys</h1>
<ApiKeysPage {data} {form} pathname="/cbt/keys" allowedKinds={['api']} pageTitle="API keys — Cross Browser Test (CBT) — Corridora"/>

<style>
  h1 {margin:0 0 var(--space-6);font-family:var(--font-display);font-size:var(--font-size-page-title);line-height:var(--line-height-title);font-weight:var(--display-weight);}
</style>
