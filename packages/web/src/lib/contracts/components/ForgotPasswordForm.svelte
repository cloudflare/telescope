<script lang="ts">
import { onDestroy } from "svelte";
import { authRequest } from "../auth.ts";
import TextField from "@corridora/design-system/components/TextField.svelte";
import AuthFeedback from "@corridora/design-system/components/AuthFeedback.svelte";
import AuthForm from "@corridora/design-system/components/AuthForm.svelte";
let {
  onSubmit = (values, signal) => authRequest("forgot-password", values, signal),
}: { onSubmit?: (values: { email: string }, signal: AbortSignal) => Promise<unknown> } = $props();
let email = $state("");
let pending = $state(false);
let sent = $state(false);
let error = $state("");
let request: AbortController | undefined;
onDestroy(() => request?.abort());
async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (pending) return;
  const current = (request = new AbortController());
  pending = true;
  error = "";
  try {
    await onSubmit({ email: email.trim() }, current.signal);
    if (!current.signal.aborted) sent = true;
  } catch (cause) {
    if (!current.signal.aborted)
      error = cause instanceof Error ? cause.message : "Could not send the reset link.";
  } finally {
    if (!current.signal.aborted) pending = false;
  }
}
</script>
{#if sent}
  <AuthFeedback
    message="If an account exists for that email, we sent a reset link."
    tone="success"
  />
  <p>Check your inbox for a link to choose a new password.</p>
{:else}
  <AuthForm
    action="/auth-api/forgot-password"
    onsubmit={submit}
    {pending}
    {error}
    disabled={pending}
    submitLabel="Send reset link"
    busyLabel="Sending…"
    ><TextField
      label="Email"
      name="email"
      type="email"
      autocomplete="email"
      required
      bind:value={email}
    /></AuthForm
  >
{/if}
<style>
  p {
    color: var(--muted);
    font-size: 11px;
    line-height: 1.6;
  }
</style>
