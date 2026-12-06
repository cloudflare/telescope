<script lang="ts">
  import { onMount } from 'svelte';
  import { analyticsConsent, type AnalyticsConsentSnapshot } from './browser-consent.ts';

  let { preferenceLinks = [] }: { preferenceLinks?: { label: string; href: string }[] } = $props();
  let snapshot = $state<AnalyticsConsentSnapshot | null>(null);
  let allowAnalytics = $state(false);
  let message = $state('');
  const status = $derived(snapshot?.state === 'granted' ? 'Allowed' : snapshot?.state === 'denied' ? 'Off' : 'Not chosen');

  onMount(() => analyticsConsent.subscribe(value => {
    snapshot = value;
    allowAnalytics = value.state === 'granted';
    message = '';
  }));

  function save(event: SubmitEvent) {
    event.preventDefault();
    snapshot = analyticsConsent.setChoice(allowAnalytics ? 'granted' : 'denied');
    message = snapshot.persistenceError ? '' : 'Privacy preferences saved.';
  }
</script>

<section class="analytics-profile-preferences" aria-labelledby="analytics-profile-title">
  <h2 id="analytics-profile-title">Privacy preferences</h2>
  <p>Manage optional analytics for this browser across corridora.ai and its subdomains. Required storage stays enabled.</p>
  <p>Analytics: <strong>{status}</strong></p>
  <form aria-label="Privacy preferences" onsubmit={save}>
    <label><input type="checkbox" bind:checked={allowAnalytics} disabled={!snapshot}/> Allow optional analytics for this browser</label>
    <p>Analytics sends page performance and error information to Corridora using a session identifier. Your choice takes effect when saved and expires after 180 days.</p>
    <div class="privacy-actions"><button type="submit" disabled={!snapshot}>Save</button></div>
    {#if snapshot?.persistenceError}<p role="alert">Your browser could not save this preference. Analytics remains off.</p>
    {:else if message}<p role="status">{message}</p>{/if}
  </form>
  {#if preferenceLinks.length}
    <p>Your corridora.ai choice is shared. You can also open privacy preferences on:</p>
    <ul>
      {#each preferenceLinks as link (link.href)}
        <li><a href={link.href}>{link.label}</a></li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .analytics-profile-preferences {
    padding: var(--space-6, 24px);
    border: 1px solid var(--panel-border, var(--line, var(--border, #d5dce5)));
    border-radius: var(--radius, 8px);
    background: var(--surface, #fff);
    color: var(--ink, #152032);
  }
  h2 { margin: 0; font-size: var(--font-size-section-title, 1rem); }
  p { margin: 12px 0; font-size: var(--font-size-ui, 0.875rem); line-height: 1.5; }
  ul { margin: 0; padding-inline-start: 20px; font-size: var(--font-size-ui, 0.875rem); line-height: 1.75; }
  .privacy-actions { display: flex; flex-wrap: wrap; gap: 12px; }
  label { display: flex; align-items: center; gap: 8px; font-size: var(--font-size-ui, 0.875rem); }
  button {
    border: 1px solid var(--line, var(--border, #727b88));
    border-radius: 4px;
    padding: 8px 12px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--font-size-ui, 0.875rem);
    cursor: pointer;
  }
  a { color: inherit; text-underline-offset: 0.15em; }
  button:focus-visible, a:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
</style>
