<script lang="ts">
  import { onMount } from 'svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';

  interface TurnstileApi {
    render(container: HTMLElement, options: {
      sitekey: string;
      action: string;
      theme: 'auto';
      size: 'flexible';
      'refresh-expired': 'auto';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
      'timeout-callback': () => void;
    }): string | undefined;
    reset(id: string): void;
    remove(id: string): void;
  }

  let { siteKey, token = $bindable(''), resetVersion = 0, action = 'signup',
    message = 'Complete the security check to create your account.' }: {
    siteKey: string;
    token?: string;
    resetVersion?: number;
    action?: string;
    message?: string;
  } = $props();
  let container = $state<HTMLDivElement>();
  let error = $state('');
  let api: TurnstileApi | undefined;
  let widgetId: string | undefined;

  $effect(() => {
    resetVersion;
    token = '';
    if (widgetId !== undefined) {
      try { api?.reset(widgetId); }
      catch { error = 'The security check could not restart. Reload the page to try again.'; }
    }
  });

  onMount(() => {
    let active = true;
    let poll: ReturnType<typeof setInterval> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let rendering = false;
    const currentApi = () => (window as Window & { turnstile?: TurnstileApi }).turnstile;
    const stopWaiting = () => { clearInterval(poll); clearTimeout(timeout); };
    const failed = () => {
      if (!active) return;
      stopWaiting();
      token = '';
      error = 'The security check could not load. Reload the page to try again.';
    };
    const expired = () => {
      if (!active) return;
      token = '';
      error = 'The security check expired. Complete a new check to continue.';
    };
    const render = () => {
      const available = currentApi();
      if (!active || !container?.isConnected || !available?.render || rendering || widgetId !== undefined) return;
      api = available;
      rendering = true;
      try {
        widgetId = available.render(container, {
          sitekey: siteKey,
          action,
          theme: 'auto',
          size: 'flexible',
          'refresh-expired': 'auto',
          callback: value => { if (active) { token = value; error = ''; } },
          'expired-callback': expired,
          'timeout-callback': expired,
          'error-callback': () => {
            if (active) { token = ''; error = 'The security check failed. Please try the check again.'; }
          },
        });
        if (widgetId === undefined) throw new Error('Security check unavailable.');
        stopWaiting();
      } catch { failed(); }
    };
    let script = Array.from(document.scripts).find(candidate => {
      try {
        const source = new URL(candidate.src);
        return source.origin === 'https://challenges.cloudflare.com' && source.pathname === '/turnstile/v0/api.js';
      } catch { return false; }
    });
    if (!script && !currentApi()) {
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      document.head.append(script);
    }
    script?.addEventListener('load', render);
    script?.addEventListener('error', failed);
    poll = setInterval(render, 100);
    timeout = setTimeout(failed, 15000);
    render();

    return () => {
      active = false;
      stopWaiting();
      script?.removeEventListener('load', render);
      script?.removeEventListener('error', failed);
      if (widgetId !== undefined) {
        try { api?.remove(widgetId); }
        catch { /* The widget may already have been removed during navigation. */ }
      }
    };
  });
</script>

<div class="signup-security">
  <p>{message}</p>
  <div class="challenge" bind:this={container}></div>
  <AuthFeedback message={error} tone="error"/>
</div>

<style>
  .signup-security {display:grid;gap:var(--space-3);padding:var(--space-5);border:1px solid var(--line);border-radius:var(--radius-lg);background:var(--surface);}
  .challenge {min-height:65px;}
  p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-control);}
</style>
