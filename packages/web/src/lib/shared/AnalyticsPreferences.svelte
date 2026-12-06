<script lang="ts">
import { onMount, tick } from "svelte";
import {
  analyticsConsent,
  OPEN_ANALYTICS_PREFERENCES_EVENT,
  type AnalyticsConsentSnapshot,
} from "./browser-consent.ts";

let { profileHref = "/settings" }: { profileHref?: string } = $props();
let snapshot = $state<AnalyticsConsentSnapshot>(analyticsConsent.getSnapshot());
let mounted = $state(false);
let open = $state(false);
let rejectButton = $state<HTMLButtonElement>();
let returnFocus: HTMLElement | null = null;

async function showPreferences() {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  open = true;
  await tick();
  if (open) rejectButton?.focus({ preventScroll: true });
}

onMount(() => {
  mounted = true;
  const unsubscribe = analyticsConsent.subscribe((value) => {
    snapshot = value;
    if (value.state === "pending") void showPreferences();
    else if (open) close();
  });
  const show = () => { void showPreferences(); };
  window.addEventListener(OPEN_ANALYTICS_PREFERENCES_EVENT, show);
  // Profile links can reopen the shared domain preference on any participating site.
  if (new URL(window.location.href).searchParams.get("privacy") === "preferences") show();
  return () => {
    unsubscribe();
    window.removeEventListener(OPEN_ANALYTICS_PREFERENCES_EVENT, show);
  };
});

function close() {
  open = false;
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
}

function choose(choice: "granted" | "denied") {
  snapshot = analyticsConsent.setChoice(choice);
  if (!snapshot.persistenceError) close();
}
</script>

{#if mounted && open}
  <section
    id="analytics-preferences"
    class="privacy-preferences"
    role="region"
    aria-labelledby="privacy-preferences-title"
    data-testid="privacy-preferences"
  >
    <div>
      <h2 id="privacy-preferences-title">Privacy preferences</h2>
      <p>
        Essential storage keeps sign-in, security and your preferences working. Optional analytics
        sends page performance and error information to Corridora, using a session identifier.
        On corridora.ai, this choice applies across all Corridora subdomains.
        Analytics is off until you allow it.
      </p>
      <p class="privacy-preferences-status">
        Analytics: {snapshot.state === "granted" ? "allowed" : "off"}. Change your choice anytime
        using Privacy preferences in <a href={profileHref}>your profile</a>. Choices expire after
        180 days.
      </p>
      {#if snapshot.persistenceError}
        <p role="alert">Your browser could not save this preference. Analytics remains off.</p>
      {/if}
    </div>
    <div class="privacy-preferences-actions">
      <button type="button" bind:this={rejectButton} onclick={() => choose("denied")}>
        Essential only
      </button>
      <button type="button" onclick={() => choose("granted")}>Allow analytics</button>
      {#if snapshot.state !== "pending"}
        <button type="button" onclick={close}>Close</button>
      {/if}
    </div>
  </section>
{/if}

<style>
.privacy-preferences {
  position: fixed;
  z-index: 1000;
  inset: auto 20px 20px;
  max-width: 900px;
  margin-inline: auto;
  padding: 22px;
  border: 1px solid var(--line-strong, var(--border, #727b88));
  border-radius: var(--radius-lg, 0.65rem);
  background: var(--surface, #fff);
  color: var(--ink, #152032);
  box-shadow: 0 8px 30px rgb(0 0 0 / 18%);
  font-family: var(--font-sans, system-ui, sans-serif);
}
.privacy-preferences h2 {
  margin: 0 0 10px;
  font-size: 1.2rem;
}
.privacy-preferences p {
  margin: 8px 0;
  line-height: 1.55;
}
.privacy-preferences-status {
  color: var(--muted, #596273);
  font-size: 0.9rem;
}
.privacy-preferences-status a {
  color: inherit;
  text-decoration: underline;
}
.privacy-preferences-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 16px;
}
.privacy-preferences-actions button {
  padding: 10px 14px;
  border: 1px solid var(--line-strong, var(--border, #727b88));
  border-radius: var(--radius, 0.35rem);
  background: var(--surface, #fff);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
button:focus-visible,
a:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 3px;
}
@media (max-width: 600px) {
  .privacy-preferences {
    inset-inline: 10px;
    bottom: 10px;
    max-height: calc(100dvh - 20px);
    overflow: auto;
    padding: 16px;
  }
  .privacy-preferences-actions button {
    flex: 1;
  }
}
</style>
