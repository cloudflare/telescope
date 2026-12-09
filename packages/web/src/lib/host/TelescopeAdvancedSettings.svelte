<script lang="ts">
  import { flushSync } from 'svelte';
  import type { Snippet } from 'svelte';
  import Tabs from '@corridora/design-system/components/Tabs.svelte';
  import Tooltip from '@corridora/design-system/components/Tooltip.svelte';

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
    { id: 'runs', label: '# runs', content: runs, disabled: false },
    { id: 'throttling', label: 'Throttling', content: throttling, disabled: false },
    ...(requests ? [{ id: 'requests', label: 'Requests', content: requests, disabled: false }] : []),
    ...(browser ? [{ id: 'browser', label: 'Browser', content: browser, disabled: false }] : []),
    { id: 'scripting', label: 'Scripting', ariaLabel: 'Scripting (coming soon)', content: scripting, disabled: true },
    ...(bulk ? [{ id: 'bulk', label: 'Bulk testing', ariaLabel: 'Bulk testing (coming soon)', content: bulk, disabled: true }] : []),
  ]);
  let activeTab = $state('runs');
  let comingSoonAnchor = $state<HTMLButtonElement | null>(null);
  let comingSoonOpen = $state(false);
  let revealingInvalid = false;

  // Use tab-bar hover events to show help for native disabled buttons.
  function showComingSoon(event: Event) {
    if (!(event.target instanceof Element) || event.target.closest('[role="tooltip"]')) return;
    comingSoonAnchor = event.target.closest<HTMLButtonElement>('[role="tab"]:disabled');
    comingSoonOpen = Boolean(comingSoonAnchor);
  }

  function revealInvalid(event: Event & { currentTarget: HTMLDetailsElement }) {
    if (revealingInvalid || !(event.target instanceof HTMLElement)) return;
    const tab = event.target.closest<HTMLElement>('[data-advanced-tab]')?.dataset.advancedTab;
    if (!tab || !tabs.some(option => option.id === tab && !option.disabled)) return;

    // Native form validation can report several fields during a single submission.
    revealingInvalid = true;
    setTimeout(() => { revealingInvalid = false; }, 0);
    event.currentTarget.open = true;
    flushSync(() => { activeTab = tab; });
  }
</script>

{#snippet emptyTrigger()}{/snippet}

<details class="advanced-settings" oninvalidcapture={revealInvalid}>
  <summary>Advanced settings</summary>
  <div class="settings">
    <div class="advanced-tabs" role="presentation" onpointerover={showComingSoon}
      onpointerleave={() => comingSoonOpen = false} onfocusin={showComingSoon}
      onfocusout={() => comingSoonOpen = false}>
      <Tabs {tabs} bind:value={activeTab} label="Advanced settings" {idPrefix} externalPanels/>
      <Tooltip content="Coming soon" anchorElement={comingSoonAnchor} bind:open={comingSoonOpen} trigger={emptyTrigger}/>
    </div>
    <div class="tab-panels">
      {#each tabs as tab (tab.id)}
        <div class="cx-tab-panel" id={`${idPrefix}-panel-${tab.id}`} role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-${tab.id}`} tabindex="0" data-advanced-tab={tab.id}
          hidden={activeTab !== tab.id}>
          {#if !tab.disabled}{@render tab.content()}{/if}
        </div>
      {/each}
    </div>
  </div>
</details>

<style>
  details { min-width: 0; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
  .advanced-settings > summary { cursor: pointer; padding: var(--space-2) var(--space-3); background: var(--panel-header-bg); color: var(--ink); font-size: var(--font-size-ui); font-weight: 600; line-height: var(--line-height-ui); border-radius: inherit; }
  .advanced-settings > summary:focus-visible { outline: var(--control-focus-outline); outline-offset: 2px; }
  details[open] > summary { border-bottom: 1px solid var(--panel-header-border); border-end-start-radius: 0; border-end-end-radius: 0; }
  .settings { min-width: 0; padding: var(--space-3); }
  .tab-panels { position: relative; min-width: 0; }
  .cx-tab-panel { position: absolute; inset: 0; overflow: auto; }
  .cx-tab-panel:not([hidden]) { display: grid; align-content: start; gap: var(--space-4); }
  /* Keep Throttling in flow to size every tab, including at narrower widths. */
  .cx-tab-panel[data-advanced-tab='throttling'] { position: relative; overflow: visible; }
  /* Override the shared [hidden] display rule while keeping the reference invisible. */
  .cx-tab-panel[data-advanced-tab='throttling'][hidden] { display: block !important; visibility: hidden; pointer-events: none; }
</style>
