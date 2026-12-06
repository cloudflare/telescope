<script lang="ts">
  import { flushSync } from 'svelte';
  import type { Snippet } from 'svelte';
  import Tabs from '@corridora/design-system/components/Tabs.svelte';

  let { runs, throttling, scripting, bulk, requests, browser }: {
    runs: Snippet;
    throttling: Snippet;
    scripting: Snippet;
    bulk?: Snippet;
    requests?: Snippet;
    browser?: Snippet;
  } = $props();

  const idPrefix = $props.id();
  const tabs = $derived([
    { id: 'runs', label: '# runs', content: runs },
    { id: 'throttling', label: 'Throttling', content: throttling },
    ...(requests ? [{ id: 'requests', label: 'Requests', content: requests }] : []),
    ...(browser ? [{ id: 'browser', label: 'Browser', content: browser }] : []),
    { id: 'scripting', label: 'Scripting', content: scripting },
    ...(bulk ? [{ id: 'bulk', label: 'Bulk testing', content: bulk }] : []),
  ]);
  let activeTab = $state('runs');
  let revealingInvalid = false;

  function revealInvalid(event: Event & { currentTarget: HTMLDetailsElement }) {
    if (revealingInvalid || !(event.target instanceof HTMLElement)) return;
    const tab = event.target.closest<HTMLElement>('[data-advanced-tab]')?.dataset.advancedTab;
    if (!tab) return;

    // Native form validation can report several fields during a single submission.
    revealingInvalid = true;
    setTimeout(() => { revealingInvalid = false; }, 0);
    event.currentTarget.open = true;
    flushSync(() => { activeTab = tab; });
  }
</script>

<details oninvalidcapture={revealInvalid}>
  <summary>Advanced settings</summary>
  <div class="settings">
    <Tabs {tabs} bind:value={activeTab} label="Advanced settings" {idPrefix} externalPanels/>
    {#each tabs as tab (tab.id)}
      <div class="cx-tab-panel" id={`${idPrefix}-panel-${tab.id}`} role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-${tab.id}`} tabindex="0" data-advanced-tab={tab.id}
        hidden={activeTab !== tab.id}>
        {@render tab.content()}
      </div>
    {/each}
  </div>
</details>

<style>
  details { min-width: 0; }
  summary { cursor: pointer; }
  .settings { margin-block-start: var(--space-3); }
</style>
