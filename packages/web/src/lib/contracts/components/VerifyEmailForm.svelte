<script lang="ts">
import { onDestroy } from "svelte";
import { authRequest, passwordConfirmationError } from "../auth.ts";
import PasswordConfirmationFields from "@corridora/design-system/components/PasswordConfirmationFields.svelte";
import AuthFeedback from "@corridora/design-system/components/AuthFeedback.svelte";
import AuthForm from "@corridora/design-system/components/AuthForm.svelte";
let {
  token = "",
  requiresPassword = false,
  verificationError = "",
  onSubmit = (values, signal) => authRequest("verify-email", values, signal),
  onSuccess,
}: {
  token?: string;
  requiresPassword?: boolean;
  verificationError?: string;
  onSubmit?: (values: { token: string; password?: string }, signal: AbortSignal) => Promise<unknown>;
  onSuccess?: () => void;
} = $props();
let pending = $state(false);
let verified = $state(false);
let error = $state("");
let password = $state("");
let confirmation = $state("");
let request: AbortController | undefined;
onDestroy(() => request?.abort());
$effect(() => {
  token;
  request?.abort();
  pending = false;
  verified = false;
  error = "";
});
async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (pending || !token) return;
  error = requiresPassword ? passwordConfirmationError(password, confirmation) : "";
  if (error) return;
  const current = (request = new AbortController());
  pending = true;
  error = "";
  try {
    await onSubmit(requiresPassword ? { token, password } : { token }, current.signal);
    if (!current.signal.aborted) {
      verified = true;
      onSuccess?.();
    }
  } catch (cause) {
    if (!current.signal.aborted)
      error = cause instanceof Error ? cause.message : "Could not verify your email.";
  } finally {
    password = "";
    confirmation = "";
    if (!current.signal.aborted) pending = false;
  }
}
</script>
{#if verified}
  <AuthFeedback message="Your email is verified. Continue to your workspace." tone="success" />
  <a href="/" data-sveltekit-reload>Continue</a>
{:else if !token}
  <AuthFeedback
    message="The verification link is missing. Open the link from your email to continue."
    tone="error"
  />
{:else if verificationError}
  <AuthFeedback message={verificationError} tone="error" />
{:else}
  {#if !requiresPassword}<AuthFeedback message="Confirm your email address to finish setting up your account." />{/if}
  <AuthForm
    action="/auth-api/verify-email"
    onsubmit={submit}
    {pending}
    {error}
    submitLabel={requiresPassword ? "Verify and create account" : "Verify email"}
    busyLabel="Verifying…"
  >{#if requiresPassword}<PasswordConfirmationFields bind:password bind:confirmation/>{/if}</AuthForm>
{/if}
<style>
  a {
    font-size: 11px;
    color: var(--button-primary-bg);
  }
</style>
