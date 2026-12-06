<script lang="ts">
import { onDestroy, type Snippet } from "svelte";
import { authRequest, safeAuthRedirect } from "../auth.ts";
import TextField from "@corridora/design-system/components/TextField.svelte";
import PasswordField from "@corridora/design-system/components/PasswordField.svelte";
import AuthForm from "@corridora/design-system/components/AuthForm.svelte";
import AuthFeedback from "@corridora/design-system/components/AuthFeedback.svelte";
let {
  enabled = true,
  redirectTo = "/",
  signupUrl = "",
  onSubmit = (values, signal) => authRequest("login", values, signal),
  onSuccess,
  alternatives,
}: {
  enabled?: boolean;
  redirectTo?: string;
  signupUrl?: string;
  onSubmit?: (
    values: { username: string; password: string },
    signal: AbortSignal,
  ) => Promise<unknown>;
  onSuccess?: () => void;
  alternatives?: Snippet;
} = $props();
let username = $state("");
let password = $state("");
let pending = $state(false);
let error = $state("");
let request: AbortController | undefined;
onDestroy(() => {
  request?.abort();
  password = "";
});
async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (pending || !enabled) return;
  const current = (request = new AbortController());
  pending = true;
  error = "";
  try {
    await onSubmit({ username: username.trim(), password }, current.signal);
    if (!current.signal.aborted) {
      if (onSuccess) onSuccess();
      else window.location.assign(safeAuthRedirect(redirectTo));
    }
  } catch (cause) {
    if (!current.signal.aborted)
      error = cause instanceof Error ? cause.message : "Could not sign in.";
  } finally {
    password = "";
    if (!current.signal.aborted) pending = false;
  }
}
</script>
{#if !enabled}
  <AuthFeedback
    message="Password sign-in is unavailable on this host. Use your workspace’s supported sign-in flow."
  />
{/if}
<AuthForm
  action="/auth-api/login"
  onsubmit={submit}
  {pending}
  {error}
  disabled={!enabled}
  submitLabel="Sign in"
  busyLabel="Signing in…"
>
  <TextField
    label="Username or email"
    name="username"
    bind:value={username}
    required
    autocomplete="username"
  />
  <PasswordField bind:value={password} />
</AuthForm>
<div class="auth-links">
  <a href="/forgot-password">Forgot password?</a>
  {#if signupUrl}
    <a href={signupUrl}>Create account</a>
  {/if}
</div>
{#if alternatives}
  {@render alternatives()}
{/if}
<style>
  .auth-links {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 16px;
    font-size: 11px;
  }
  .auth-links a {
    color: var(--button-primary-bg);
  }
</style>
