<script lang="ts">
  import { onMount } from 'svelte';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import CorporateFooter from '../product/marketing/CorporateFooter.svelte';
  import TelescopeChrome from '../../src/lib/host/TelescopeChrome.svelte';
  import { TELESCOPE_DEMO_PATH } from '../../src/lib/host/telescope-demo.ts';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import { provideDateFormatting } from '@corridora/design-system/date-format-context.ts';
  import { telescopeWorkspaceHref } from '../../src/lib/host/telescope-workspace.ts';
  import { provideTelescope } from './workspace.svelte.ts';
  import { telescopeRoutePath } from '../../src/lib/location-paths.ts';

  let { children } = $props();
  const workspace = provideTelescope(page.data.localControllerEnabled === true, page.data.session?.user.id ?? null, page.data.session?.user.email ?? null);
  provideDateFormatting(() => page.data.session?.preferences);
  const live = $derived(page.data.localControllerEnabled === true);
  const runLocation = $derived(page.data.runLocation === true);
  const user = $derived(page.data.session?.user);
  const accountName = $derived(user?.full_name?.trim() || [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || user?.email || 'Profile');
  const resultsHref = $derived(runLocation ? telescopeWorkspaceHref(page.data.runLocationCentralHref, page.data.telescopeWorkspace) : '/cbt/results');
  const demoHref = $derived(runLocation ? new URL(TELESCOPE_DEMO_PATH, page.data.runLocationCentralHref).href : undefined);
  const homeHref = $derived(runLocation ? new URL('/cbt', resultsHref).href : '/cbt');
  const additionalNavigation = $derived(!live && !runLocation
    ? [{ label: 'Upload', href: '/cbt/upload', current: page.url.pathname === '/cbt/upload' }]
    : []);
  const routePath = $derived(telescopeRoutePath(page.url.pathname, base));
  const authPage = $derived(/^\/cbt\/(login|signup|verify|accept-invite|forgot-password|reset-password|logout)(\/|$)/.test(routePath));
  const active = $derived(/^\/cbt\/(?:runs?|locations)(\/|$)/.test(routePath) ? 'run'
    : /^\/cbt\/results(\/|$)/.test(routePath) ? 'results'
    : routePath === '/cbt' ? 'home' : undefined);
  const sharedOrigin = base.startsWith('/cbt/locations/');
  const account = $derived(user ? {
    name: accountName, email: user.email, profileHref: page.data.profileHref, apiKeysHref: page.data.apiKeysHref,
    avatarUrl: user.has_avatar ? sharedOrigin ? '/settings/avatar' : runLocation ? undefined : '/cbt/profile/avatar' : undefined,
    onLogout: sharedOrigin ? undefined : async (signal: AbortSignal) => {
      const response = await fetch('/cbt/auth-api/logout', { method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' }, body: '{}', signal });
      if (!response.ok) throw new Error('Could not log out. Please try again.');
    },
    onLoggedOut: () => window.location.assign(runLocation ? page.data.runTestHref : '/cbt'),
    logoutAction: sharedOrigin ? '/logout?/submit' : '/cbt/auth-api/logout',
  } : undefined);
  onMount(() => {
    if (runLocation) return;
    workspace.restore();
    if (user) void workspace.loadAccountHistory().then(() => workspace.syncSignupHistory());
  });
  $effect(() => workspace.setUser(page.data.session?.user.id ?? null, page.data.session?.user.email ?? null));
  $effect(() => { workspace.layout; workspace.savePreference(); });
</script>

<TelescopeChrome {active} {homeHref} runHref={page.data.runTestHref} {resultsHref} {demoHref} {account}
  loginHref={page.data.loginHref} registrationHref={runLocation ? page.data.registrationHref : undefined} {additionalNavigation}>
  {#snippet footer()}<CorporateFooter publicBase="https://corridora.ai" productBrand/>{/snippet}
  {#snippet notice()}
    {#if !authPage}
      <div class="preview-notice">
        {#if runLocation}
          <div><StatusBadge label="Test location" tone="good" dot={false}/></div>
        {:else if live}
          <div><StatusBadge label="Server workspace" tone="good" dot={false}/><span>Tests run here. Server captures stay on this host. Previous browser runs upload only if you choose to sync them during signup.</span></div>
        {:else}
          <div><StatusBadge label="Design preview" tone="info" dot={false}/><span>Illustrative runs stay in this browser unless you choose to sync their history during signup.</span></div>
          <ButtonGroup label="Preview controls" compact>
            <button type="button" onclick={() => workspace.reset()}>Reset Cross Browser Test (CBT) data</button>
            <a href="/preview">All Cross Browser Test (CBT) pages</a>
          </ButtonGroup>
        {/if}
      </div>
    {/if}
  {/snippet}
  {#if page.data.sessionError}<AuthFeedback message={page.data.sessionError}/>{/if}
  {#if workspace.storageNotice}<AuthFeedback message={workspace.storageNotice}/>{/if}
  {#if workspace.syncPending}<p role="status">Uploading your previous runs to your account…</p>{/if}
  {#if workspace.syncNotice}<AuthFeedback message={workspace.syncNotice}/>{/if}
  {#if workspace.syncNotice && workspace.signupConsent?.choice === 'sync'}
    <ButtonGroup label="Previous runs sync" align="start" compact><button type="button" disabled={workspace.syncPending} onclick={() => workspace.syncSignupHistory()}>Retry history upload</button></ButtonGroup>
  {/if}
  {#key workspace.resetVersion}{@render children()}{/key}
</TelescopeChrome>

<style>
  .preview-notice {display:flex;align-items:center;justify-content:space-between;gap:var(--space-3);padding:var(--space-3) var(--space-6);border-bottom:1px solid color-mix(in srgb, var(--dashboard-blue) 25%, var(--line));background:var(--app-topbar-bg);font-size:var(--font-size-ui);color:var(--muted);}
  .preview-notice > div:first-child {display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-3);}
  .preview-notice > :global(.button-group) {width:auto;flex-shrink:0;}
  @media(max-width:1000px) {.preview-notice {align-items:flex-start;flex-direction:column;}}
  @media(max-width:600px) {.preview-notice {padding:var(--space-4);}}
</style>
