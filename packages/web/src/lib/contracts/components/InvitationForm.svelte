<script lang="ts">
import { onDestroy, untrack } from "svelte";
import { authRequest, passwordConfirmationError, type Invitation } from "../auth.ts";
import TextField from "@corridora/design-system/components/TextField.svelte";
import PasswordConfirmationFields from "@corridora/design-system/components/PasswordConfirmationFields.svelte";
import AuthFeedback from "@corridora/design-system/components/AuthFeedback.svelte";
import AuthForm from "@corridora/design-system/components/AuthForm.svelte";
let {
  token = "",
  loadInvitation = (value, signal) => authRequest<Invitation>("invite", { token: value }, signal),
  onSubmit = (values, signal) => authRequest("accept-invite", values, signal),
  onSuccess,
  invitationData,
  invitationError = '',
  accountEmail,
  accountVerified = false,
}: {
  token?: string;
  loadInvitation?: (token: string, signal: AbortSignal) => Promise<Invitation>;
  onSubmit?: (
    values: { token: string; password?: string; name?: string },
    signal: AbortSignal,
  ) => Promise<unknown>;
  onSuccess?: () => void;
  invitationData?: Invitation | null;
  invitationError?: string;
  accountEmail?: string;
  accountVerified?: boolean;
} = $props();
let invitation = $state<Invitation | null>(untrack(() => invitationData ?? null));
let loading = $state(untrack(() => invitationData === undefined));
let loadError = $state(untrack(() => invitationError || (invitationData?.expired ? 'This invitation has expired. Ask your organization administrator for a new link.' : '')));
let pending = $state(false);
let error = $state("");
let name = $state("");
let password = $state("");
let confirmation = $state("");
let request: AbortController | undefined;
const existing = $derived(invitation?.kind === 'organization' && invitation.existing_account === true);
const matchingAccount = $derived(!!accountEmail && accountEmail.toLowerCase() === invitation?.email.toLowerCase());
const inviteDestination = $derived(`/accept-invite?${new URLSearchParams({ token })}`);
const continueQuery = $derived(new URLSearchParams({ redirect: inviteDestination }).toString());
$effect(() => {
  const value = token;
  const controller = new AbortController();
  request?.abort();
  pending = false;
  invitation = null;
  loadError = "";
  password = "";
  confirmation = "";
  error = "";
  name = "";
  if (invitationData !== undefined) {
    invitation = invitationData;
    loadError = invitationError || (invitationData?.expired ? 'This invitation has expired. Ask your organization administrator for a new link.' : '');
    loading = false;
    return;
  }
  if (!value) {
    loading = false;
    return;
  }
  loading = true;
  void loadInvitation(value, controller.signal)
    .then((result) => {
      if (controller.signal.aborted) return;
      if (result.expired)
        loadError =
          "This invitation has expired. Ask your organization administrator for a new link.";
      else invitation = result;
    })
    .catch((cause) => {
      if (!controller.signal.aborted)
        loadError = cause instanceof Error ? cause.message : "Could not load the invitation.";
    })
    .finally(() => {
      if (!controller.signal.aborted) loading = false;
    });
  return () => controller.abort();
});
onDestroy(() => {
  request?.abort();
  password = "";
  confirmation = "";
});
async function submit(event: SubmitEvent) {
  event.preventDefault();
  if (pending || !invitation) return;
  error = existing ? "" : passwordConfirmationError(password, confirmation);
  if (error) return;
  const current = (request = new AbortController());
  pending = true;
  try {
    const result = await onSubmit(existing ? { token } : { token, password, name: name.trim() }, current.signal);
    if (!current.signal.aborted) {
      if (onSuccess) onSuccess();
      else window.location.replace(result && typeof result === 'object' && 'signed_in' in result && result.signed_in ? '/tenants' : '/login?accepted=1');
    }
  } catch (cause) {
    if (!current.signal.aborted)
      error = cause instanceof Error ? cause.message : "Could not accept the invitation.";
  } finally {
    password = "";
    confirmation = "";
    if (!current.signal.aborted) pending = false;
  }
}
</script>
{#if !token}
  <AuthFeedback
    message="The invitation link is missing. Open the link from your invitation email."
    tone="error"
  />
{:else if loading}
  <AuthFeedback message="Loading invitation…" />
{:else if loadError}
  <AuthFeedback message={loadError} tone="error" />
{:else if invitation}
  <dl>
    <div>
      <dt>Organization</dt>
      <dd>{invitation.tenant_name}</dd>
    </div>
    <div>
      <dt>Email</dt>
      <dd>{invitation.email}</dd>
    </div>
  </dl>
  {#if existing && !accountEmail}
    <AuthFeedback message="Sign in with the account for this email address to join the organization."/>
    <a href={`/login?${continueQuery}`}>Sign in to accept</a>
  {:else if accountEmail && invitation.kind === 'organization' && !matchingAccount}
    <AuthFeedback message="This invitation was sent to a different email address." tone="error"/>
    <a href={`/logout?${continueQuery}`}>Sign out and switch accounts</a>
  {:else if existing && !accountVerified}
    <AuthFeedback message="Verify your account email before joining the organization." tone="error"/>
  {:else}
    <AuthForm action="/auth-api/accept-invite" onsubmit={submit} {pending} {error} disabled={pending}
      submitLabel="Join organization" busyLabel="Joining…">
      {#if !existing}
        <TextField label="Display name" name="name" hint="Optional" autocomplete="name" bind:value={name}/>
        <PasswordConfirmationFields bind:password bind:confirmation/>
      {/if}
    </AuthForm>
  {/if}
{/if}
<style>
  dl {
    display: grid;
    gap: 10px;
    margin: 0 0 16px;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--table-detail-bg);
    font-size: 11px;
  }
  dt {
    font-size: 11px;
    color: var(--muted);
  }
  dd {
    margin: 3px 0 0;
    overflow-wrap: anywhere;
  }
</style>
