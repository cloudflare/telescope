<script lang="ts">
  import { beforeNavigate } from '$app/navigation';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import '@corridora/design-system/styles.css';
  import AnalyticsPreferences from '../lib/shared/AnalyticsPreferences.svelte';
  import { analyticsConsent } from '../lib/shared/browser-consent.ts';
  import { connectConsentRum } from '../lib/shared/consent-rum.ts';
  import { sendTelescopeClientTiming, telescopeNavigationTiming, telescopeTelemetryRoute, telescopeTimingHasConsent } from '../../(app)/telescope/client-telemetry.ts';
  import type { LayoutProps } from './$types';

  let { data, children }: LayoutProps = $props();

  onMount(() => connectConsentRum());

  onMount(() => {
    const consent = analyticsConsent.getSnapshot();
    const route = data.telescopeClientTelemetryEnabled ? telescopeTelemetryRoute(page.url, base) : undefined;
    if (!route || consent.state !== 'granted') return;
    let timeout: number | undefined;
    const afterLoad = () => {
      timeout = window.setTimeout(() => {
        const entry = performance.getEntriesByType('navigation')[0];
        if (!entry || entry.duration <= 0 || consent.grantedAt === null || entry.startTime < consent.grantedAt) return;
        const timing = telescopeNavigationTiming(route, 'document', performance.timeOrigin, entry.startTime, entry.startTime + entry.duration);
        if (timing && data.telescopeClientTelemetryEnabled
          && telescopeTimingHasConsent(timing, consent.revision, analyticsConsent.getSnapshot())) {
          sendTelescopeClientTiming(timing, consent.revision, fetch, analyticsConsent, base);
        }
      }, 0);
    };
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
    return () => {
      window.removeEventListener('load', afterLoad);
      window.clearTimeout(timeout);
    };
  });

  beforeNavigate(({ from, to, willUnload, complete }) => {
    const consent = analyticsConsent.getSnapshot();
    if (!data.telescopeClientTelemetryEnabled || consent.state !== 'granted') return;
    const route = to && !willUnload && from?.url.pathname !== to.url.pathname
      ? telescopeTelemetryRoute(to.url, base) : undefined;
    if (!route) return;
    const start = performance.now();
    void complete.then(() => {
      if (!data.telescopeClientTelemetryEnabled || telescopeTelemetryRoute(page.url, base) !== route) return;
      const timing = telescopeNavigationTiming(route, 'client', performance.timeOrigin, start, performance.now());
      if (timing) sendTelescopeClientTiming(timing, consent.revision, fetch, analyticsConsent, base);
    }).catch(() => undefined);
  });
</script>

{@render children()}
<AnalyticsPreferences profileHref={data.profileHref}/>

<style>
  :global(:root) { --panel-header-bg: var(--dashboard-blue-wash); }
</style>
