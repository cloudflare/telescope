<script lang="ts">
import { onDestroy } from "svelte";
import { authRequest, passwordConfirmationError } from "../auth.ts";
import PasswordConfirmationFields from "@corridora/design-system/components/PasswordConfirmationFields.svelte";
import AuthFeedback from "@corridora/design-system/components/AuthFeedback.svelte";
import AuthForm from "@corridora/design-system/components/AuthForm.svelte";
let {
  token = "",
  onSubmit = (values, signal) => authRequest("reset-password", values, signal),
  onSuccess,
}: {
  token?: string;
  onSubmit?: (values: { token: string; password: string }, signal: AbortSignal) => Promise<unknown>;
  onSuccess?: () => void;
} = $props();
let password = $state("");
let confirmation = $state("");
let pending = $state(false);
let error = $state("");
let request: AbortController | undefined;
onDestroy(() => {
  request?.abort();
  password = "";
  confirmation = "";
});
$effect(() => {
  token;
  request?.abort();
  pending = false;
  password = "";
  confirmation = "";
  error = "";
});
async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (pending || !token) return;
  error = passwordConfirmationError(password, confirmation);
  if (error) return;
  const current = (request = new AbortController());
  pending = true;
  try {
    await onSubmit({ token, password }, current.signal);
    if (!current.signal.aborted) {
      if (onSuccess) onSuccess();
      else window.location.replace("/login?reset=1");
    }
  } catch (cause) {
    if (!current.signal.aborted)
      error = cause instanceof Error ? cause.message : "Could not reset your password.";
  } finally {
    password = "";
    confirmation = "";
    if (!current.signal.aborted) pending = false;
  }
}
</script>
{#if !token}
  <AuthFeedback
    message="The reset link is missing. Open the link from your email or request a new one."
    tone="error"
  /><a href="/forgot-password">Request a new reset link</a>
{/if}
<AuthForm
  action="/auth-api/reset-password"
  onsubmit={submit}
  {pending}
  {error}
  disabled={pending || !token}
  submitLabel="Update password"
  busyLabel="Updating…"
  ><PasswordConfirmationFields bind:password bind:confirmation /></AuthForm
>
{#if token && error}
  <a href="/forgot-password">Request a new reset link</a>
{/if}
<style>
  a {
    display: inline-block;
    margin-bottom: 14px;
    font-size: 11px;
    color: var(--button-primary-bg);
  }
</style>
