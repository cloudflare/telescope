<script lang="ts">
  import { onDestroy } from 'svelte';
  import { page } from '$app/state';
  import AuthCard from '@corridora/design-system/components/AuthCard.svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import LoginForm from '../../src/lib/contracts/components/LoginForm.svelte';
  import SignupForm from '@corridora/design-system/components/SignupForm.svelte';
  import VerifyEmailForm from '../../src/lib/contracts/components/VerifyEmailForm.svelte';
  import InvitationForm from '../../src/lib/contracts/components/InvitationForm.svelte';
  import ForgotPasswordForm from '../../src/lib/contracts/components/ForgotPasswordForm.svelte';
  import ResetPasswordForm from '../../src/lib/contracts/components/ResetPasswordForm.svelte';
  import LogoutForm from '@corridora/design-system/components/LogoutForm.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import type { Invitation } from '../../src/lib/contracts/auth.ts';
  import { safeTelescopeRedirect, telescopeAuthHref } from '../../src/lib/auth.ts';
  import { requestTelescopeAuth } from './authRequest.ts';
  import SignupSecurityCheck from './SignupSecurityCheck.svelte';
  import { useTelescope } from './workspace.svelte.ts';
  import type { HistoryChoice } from './browser-history.ts';

  let { mode }: {
    mode: 'login' | 'signup' | 'verify' | 'accept-invite' | 'forgot-password' | 'reset-password' | 'logout';
  } = $props();
  const titles = {
    login: 'Log in to Cross Browser Test (CBT)',
    signup: 'Create your Corridora account',
    verify: 'Verify your email',
    'accept-invite': 'Finish creating your account',
    'forgot-password': 'Reset your password',
    'reset-password': 'Choose a new password',
    logout: 'Log out',
  };
  const returnTo = $derived(safeTelescopeRedirect(page.data.authReturnTo));
  const loginHref = $derived(page.data.loginHref);
  const signupHref = $derived(telescopeAuthHref('signup', returnTo));
  const siteKey = $derived(page.data.authConfig?.turnstileSiteKey ?? '');
  const token = $derived(page.url.searchParams.get('token') ?? '');
  let securityToken = $state('');
  let resetVersion = $state(0);
  let pending = $state(false);
  let registered = $state(false);
  let registrationError = $state('');
  let registrationRequest: AbortController | undefined;
  const workspace = useTelescope();
  let historyChoice = $state<HistoryChoice | ''>('');
  const setupEmails = new Map<string, string>();

  onDestroy(() => registrationRequest?.abort());

  /** Registers through Corridora's existing organization signup and emailed setup flow. */
  async function register(values: { organization: string; email: string }): Promise<void> {
    if (pending || registered) return;
    if (workspace.anonymousResults.length && !historyChoice) {
      registrationError = 'Choose whether to sync your previous runs or keep them in this browser.';
      return;
    }
    if (!siteKey || !securityToken) {
      registrationError = siteKey
        ? 'Complete the security check before creating an account.'
        : 'Registration is temporarily unavailable. Please try again later.';
      return;
    }
    const current = registrationRequest = new AbortController();
    const consentChoice = historyChoice;
    const consentIds = workspace.anonymousResults.map(result => result.id);
    pending = true;
    registrationError = '';
    try {
      await requestTelescopeAuth('preview-signup', {
        organization_name: values.organization,
        email: values.email,
        turnstile_token: securityToken,
      }, returnTo, current.signal);
      if (!current.signal.aborted) {
        if (consentIds.length && consentChoice) workspace.rememberSignupChoice(values.email, consentChoice, consentIds);
        registered = true;
      }
    } catch (cause) {
      if (!current.signal.aborted) registrationError = cause instanceof Error
        ? cause.message : 'Could not create your account. Please try again.';
    } finally {
      securityToken = '';
      if (!current.signal.aborted) { pending = false; resetVersion++; }
    }
  }

  function continueToTelescope(): void {
    window.location.assign(returnTo);
  }

  function continueToLogin(status: 'accepted' | 'reset'): void {
    window.location.assign(`${loginHref}&${status}=1`);
  }
</script>

<svelte:head>
  <title>{titles[mode]} — Cross Browser Test (CBT) — Corridora</title>
  <meta name="robots" content="noindex, nofollow"/>
  <meta name="referrer" content="no-referrer"/>
</svelte:head>

<div class="auth-page" class:registration={mode === 'signup'}>
  {#if mode === 'signup'}
    <div class="registration-intro">
      <p class="eyebrow">Cross Browser Test (CBT) / Corridora account</p>
      <h1>{titles.signup}</h1>
      <p>Cross Browser Test (CBT) uses the same accounts as Corridora. If you already have a Corridora login, <a href={loginHref}>log in with that account</a>.</p>
      <p>Register your organization, then use the setup link in your email to choose a password and return to Cross Browser Test (CBT).</p>
    </div>
    {#if !registered && workspace.anonymousResults.length}
      <Panel title="Sync your previous runs?">
        <p>{workspace.anonymousResults.length} {workspace.anonymousResults.length === 1 ? 'run is' : 'runs are'} saved in this browser. Choose whether to add them to your new account.</p>
        <SelectField label="Previous runs" bind:value={historyChoice} placeholder="Choose what to do" required
          disabled={pending} options={[{ value: 'sync', label: 'Yes, sync previous runs to my account' }, { value: 'keep', label: 'No, keep them in this browser' }]}/>
        <p>Sync uploads these runs after your emailed account setup and first login are verified. If you keep them here, they appear after your account results. They are never uploaded just because you log in.</p>
      </Panel>
    {/if}
    {#if !registered && siteKey}
      <SignupSecurityCheck {siteKey} bind:token={securityToken} {resetVersion}/>
    {:else if !registered}
      <AuthFeedback message="Registration is temporarily unavailable. Please try again later." tone="error"/>
    {/if}
    <fieldset class="signup-fields" disabled={pending || (!registered && (!siteKey || !securityToken))} aria-busy={pending}>
      <SignupForm
        title="Register with Corridora"
        description="Your new account works with both Corridora and Cross Browser Test (CBT)."
        organization={{ label: 'Organization name', placeholder: 'Your organization' }}
        email={{ label: 'Administrator email', placeholder: 'you@example.com' }}
        submitLabel={pending ? 'Sending setup email…' : 'Create account'}
        error={registrationError}
        submitted={registered}
        loginPrompt="Already have a Corridora account?"
        loginLink={{ href: loginHref, label: 'Log In' }}
        success={{
          title: 'Check your email',
          description: 'If this email can be used for a new organization, you will receive a setup link. Open it to choose your password, then log in to return to Cross Browser Test (CBT).',
          loginPrompt: 'Already have a Corridora account?',
          loginLink: { href: loginHref, label: 'Log In' },
        }}
        onsubmit={register}
      />
    </fieldset>
  {:else}
    <AuthCard title={titles[mode]} heading="h1" eyebrow="Cross Browser Test (CBT) / Corridora account">
      {#if mode === 'login'}
        <p class="account-note">If you already have a Corridora login, use that account here. You will return to Cross Browser Test (CBT) after logging in.</p>
        {#if page.url.searchParams.get('accepted') === '1'}
          <AuthFeedback message="Your account is ready. Log in to continue to Cross Browser Test (CBT)." tone="success"/>
        {:else if page.url.searchParams.get('reset') === '1'}
          <AuthFeedback message="Password updated. Log in with your new password." tone="success"/>
        {:else if page.url.searchParams.get('logged_out') === '1'}
          <AuthFeedback message="You have logged out."/>
        {/if}
        <LoginForm
          redirectTo={returnTo}
          signupUrl={signupHref}
          onSubmit={(values, signal) => requestTelescopeAuth('login', values, returnTo, signal)}
          onSuccess={continueToTelescope}
        />
      {:else if mode === 'verify'}
        <VerifyEmailForm {token}
          onSubmit={(values, signal) => requestTelescopeAuth('verify-email', values, returnTo, signal)}
          onSuccess={continueToTelescope}/>
      {:else if mode === 'accept-invite'}
        <p class="account-note">Complete the same account setup used by Corridora. Your account works with both Corridora and Cross Browser Test (CBT).</p>
        <InvitationForm {token}
          loadInvitation={async (value, signal) => {
            const invitation = await requestTelescopeAuth<Invitation>('invite', { token: value }, returnTo, signal);
            if (!signal.aborted) setupEmails.set(value, invitation.email);
            return invitation;
          }}
          onSubmit={async (values, signal) => {
            const email = setupEmails.get(values.token);
            const response = await requestTelescopeAuth('accept-invite', values, returnTo, signal);
            if (!signal.aborted && email) workspace.completeSignup(email);
            return response;
          }}
          onSuccess={() => continueToLogin('accepted')}/>
      {:else if mode === 'forgot-password'}
        <p class="account-note">Enter the email for your Corridora account. Use the reset link in your email to choose a new password.</p>
        <ForgotPasswordForm onSubmit={(values, signal) => requestTelescopeAuth('forgot-password', values, returnTo, signal)}/>
      {:else if mode === 'reset-password'}
        <ResetPasswordForm {token}
          onSubmit={(values, signal) => requestTelescopeAuth('reset-password', values, returnTo, signal)}
          onSuccess={() => continueToLogin('reset')}/>
      {:else}
        <LogoutForm
          onSubmit={signal => requestTelescopeAuth('logout', {}, '/cbt', signal)}
          onSuccess={() => window.location.assign(page.data.runLocation ? page.data.runTestHref : '/cbt')}/>
      {/if}
      {#snippet footer()}
        <div class="auth-footer"><a href="/cbt">Cross Browser Test (CBT) home</a>{#if mode !== 'login'}<a href={loginHref}>Log In</a>{/if}</div>
      {/snippet}
    </AuthCard>
  {/if}
</div>

<style>
  .auth-page {display:grid;gap:var(--space-5);max-width:450px;margin:var(--space-6) auto;}
  .auth-page :global(.auth-card) {box-sizing:border-box;max-width:100%;}
  .registration {max-width:540px;}
  .registration-intro {display:grid;gap:var(--space-4);}
  .eyebrow {font-family:var(--font-mono);font-size:var(--font-size-meta);color:var(--link);}
  h1 {margin:0;font-family:var(--font-display);font-size:var(--font-size-page-title);line-height:var(--line-height-title);font-weight:var(--display-weight);}
  p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .account-note {margin-bottom:var(--space-5);}
  .signup-fields {min-width:0;margin:0;padding:0;border:0;}
  .signup-fields :global(.signup-form) {box-sizing:border-box;max-width:100%;}
  .auth-footer {display:flex;justify-content:space-between;flex-wrap:wrap;gap:var(--space-4);}
</style>
