<script lang="ts">
  import AdminForm from '../../../src/lib/contracts/components/AdminForm.svelte';
  import AdminEdit from '../../../src/lib/contracts/components/AdminEdit.svelte';
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import { untrack, onDestroy } from 'svelte';
  import type { SubmitFunction } from '@sveltejs/kit';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import SubPanel from '@corridora/design-system/components/SubPanel.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import FileField from '@corridora/design-system/components/FileField.svelte';
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  import NumberField from '@corridora/design-system/components/NumberField.svelte';
  import PreferenceFields from '../../../src/lib/contracts/components/PreferenceFields.svelte';
  import FormActions from '@corridora/design-system/components/FormActions.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import SecretField from '@corridora/design-system/components/SecretField.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import { useDateFormatting } from '@corridora/design-system/date-format-context.ts';
  import type { AccountResult, AccountSection, ProfilePageData } from '../host/account.ts';
  import { availableLandingOptions } from '../host/landing.ts';

  let { data, form, settingsHref = '/settings', avatarHref = '/settings/avatar', organizationAction = '/tenants?/select', pageTitle = 'Profile — Corridora' }: {
    data: ProfilePageData; form?: AccountResult | null; settingsHref?: string; avatarHref?: string; organizationAction?: string; pageTitle?: string;
  } = $props();
  const dates = useDateFormatting();
  const user = $derived(form?.user ?? data.user);
  let organizationId = $state(untrack(() => data.session?.selected_tenant_id ?? ''));
  const key = $derived(form && 'key' in form ? form.key : data.key);
  let fullName = $state(untrack(() => user.full_name ?? `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim()));
  let avatar = $state<File | null>(null), removeAvatar = $state(false), avatarVersion = $state(0);
  let preferences = $state(untrack(() => ({ ...data.preferences })));
  const landingOptions = $derived(availableLandingOptions(data.session));
  const landingHint = $derived(landingOptions.some(option => option.value === preferences.landing_page)
    ? '' : 'Your saved landing page is unavailable. With an organization selected, sign-in opens Logs until you choose another page.');
  let marketing = $state(untrack(() => data.preferences.marketing_email_opt_in));
  let overageEmail = $state(untrack(() => data.notifications?.overage_notify_email ?? false));
  let thresholdEnabled = $state(untrack(() => data.notifications?.overage_notify_pct != null));
  let threshold = $state<number | undefined>(untrack(() => data.notifications?.overage_notify_pct ?? 80));
  let keyName = $state(untrack(() => data.key?.label ?? ''));
  let keyActive = $state(untrack(() => data.key?.status === 'active'));
  let pending = $state('');
  let confirmation = $state<'roll' | null>(null);
  let deleteOpen = $state(false);
  let deleteTrigger = $state<HTMLButtonElement>();
  let deleteFeedbackAtOpen = $state.raw<AccountResult | null | undefined>();
  const deleteFeedback = $derived(form !== deleteFeedbackAtOpen && form?.section === 'key'
    ? {kind: form.error ? 'invalid' as const : 'success' as const, message: form.error || form.message || ''} : undefined);
  let token = $state<{ id: string; value: string } | null>(untrack(() => form?.token && form.key ? { id: form.key.id, value: form.token } : null));
  const blocked = $derived(data.demoMode || !!pending);
  const initials = $derived((user.full_name || user.username).slice(0, 2).toUpperCase());
  const visibleToken = $derived(key && token?.id === key.id ? token?.value ?? '' : '');
  afterNavigate(({ from }) => { if (from) token = null; });
  onDestroy(() => { token = null; });
  $effect(() => { if (token && token.id !== key?.id) token = null; });

  function submit(section: AccountSection): SubmitFunction {
    return ({ cancel }) => {
      if (blocked) { cancel(); return; }
      pending = section;
      return async ({ result, update }) => {
        try {
          let nextToken: { id: string; value: string } | null = null;
          if (result.type === 'success' && result.data) {
            const output = result.data;
            if (typeof output.token === 'string' && output.key && typeof output.key === 'object' && 'id' in output.key)
              nextToken = { id: String(output.key.id), value: output.token };
            // Keep one-time secrets out of the retained form result.
            delete output.token;
          }
          await update({ reset: false });
          if (nextToken) token = nextToken;
          if (result.type === 'success') {
            if (section === 'profile') { avatar = null; removeAvatar = false; avatarVersion++; }
            if (section === 'key') { confirmation = null; deleteOpen = false; keyName = key?.label ?? ''; keyActive = key?.status === 'active'; }
          }
        } finally { pending = ''; }
      };
    };
  }
  function confirm(action: 'roll' | 'delete') {
    if (action === 'delete') { confirmation = null; deleteFeedbackAtOpen = form; deleteOpen = true; }
    else confirmation = action;
  }
</script>

<svelte:head><title>{pageTitle}</title></svelte:head>
<div class="account-settings">
  {#if data.demoMode}<AuthFeedback message="This demo account is read-only. Profile and API key changes are disabled."/>{/if}
  <Panel title="Organization" subtitle="Choose the organization for your workspace.">
    {#if form?.section === 'organization'}<AuthFeedback message={form.error || form.message || ''} tone={form.error ? 'error' : 'success'}/>{/if}
    <form method="POST" action={organizationAction} class="organization-selection" aria-label="Organization">
      <input type="hidden" name="redirect" value={settingsHref}/>
      <SelectField name="tenant_id" label="Current organization" bind:value={organizationId} required
        placeholder="Choose an organization" disabled={!!pending || !data.session?.tenants.length}
        options={(data.session?.tenants ?? []).map(tenant => ({value:tenant.id,label:tenant.name,searchText:tenant.slug}))}/>
      {#if !data.session?.tenants.length}<p>No organizations are available for this account.</p>{/if}
      <FormActions reset={false} submitLabel="Save"
        disabled={!!pending || !organizationId || organizationId === data.session?.selected_tenant_id}/>
    </form>
  </Panel>
  <Panel title="Profile" subtitle="Your name and profile photo.">
    <AdminForm action="?/profile" enctype="multipart/form-data" label="Profile" pending={pending === 'profile'} disabled={blocked}
      enhance={node=>enhance(node,submit('profile'))}
      feedback={form?.section === 'profile' ? {kind:form.error ? 'invalid' : 'success',message:form.error || form.message || ''} : undefined}>
      <TextField label="Username" value={user.username} readonly/>
      <TextField label="Email" value={user.email ?? ''} readonly/>
      <TextField label="Name" name="full_name" bind:value={fullName} maxlength={160} autocomplete="name"/>
      <FileField name="avatar" bind:file={avatar} {initials} confirmRemoval disabled={blocked}
        imageUrl={user.has_avatar && !removeAvatar ? `${avatarHref}${avatarHref.includes('?') ? '&' : '?'}v=${avatarVersion}` : ''}
        onRemove={() => removeAvatar = true}/>
      <input type="hidden" name="clear_avatar" value={removeAvatar ? '1' : '0'}/>
    </AdminForm>
  </Panel>
  <Panel title="Preferences" subtitle="Workspace defaults and date formatting.">
    <AdminForm action="?/preferences" label="Preferences" pending={pending === 'preferences'} disabled={blocked}
      enhance={node=>enhance(node,submit('preferences'))}
      feedback={form?.section === 'preferences' ? {kind:form.error ? 'invalid' : 'success',message:form.error || form.message || ''} : undefined}>
      <PreferenceFields bind:value={preferences} organizations={data.organizations} disabled={blocked} {landingOptions} {landingHint}/>
    </AdminForm>
  </Panel>
  <Panel title="Email preferences">
    <AdminForm action="?/marketing" label="Email preferences" pending={pending === 'marketing'} disabled={blocked}
      enhance={node=>enhance(node,submit('marketing'))}
      feedback={form?.section === 'marketing' ? {kind:form.error ? 'invalid' : 'success',message:form.error || form.message || ''} : undefined}>
      <CheckboxField name="marketing_email_opt_in" label="Send me product news and updates" bind:checked={marketing} disabled={blocked}/>
    </AdminForm>
  </Panel>
  {#if data.canNotify}
    <Panel title="Organization notifications" subtitle={data.session?.selected_tenant?.name ?? ''}>
      {#if data.notificationError}<AuthFeedback message={data.notificationError} tone="error"/><a href={settingsHref} data-sveltekit-reload>Reload settings</a>{/if}
      <AdminForm action="?/notifications" label="Organization notifications" pending={pending === 'notifications'} disabled={blocked || !data.notifications}
        enhance={node=>enhance(node,submit('notifications'))}
        feedback={form?.section === 'notifications' ? {kind:form.error ? 'invalid' : 'success',message:form.error || form.message || ''} : undefined}>
        <CheckboxField name="overage_notify_email" label="Email me about storage overages" bind:checked={overageEmail}/>
        <CheckboxField name="overage_notify_pct_enabled" label="Notify me before the storage limit is reached" bind:checked={thresholdEnabled}/>
        <NumberField name="overage_notify_pct" label="Storage threshold" bind:value={threshold} min={1} max={99} unit="%" disabled={!thresholdEnabled}/>
      </AdminForm>
    </Panel>
  {/if}
  <Panel title="Personal API key" subtitle="Authenticate API requests as your account.">
    {#if data.keyError}<AuthFeedback message={data.keyError} tone="error"/><a href={settingsHref} data-sveltekit-reload>Reload settings</a>
    {:else if key}
      <p><StatusBadge label={key.status} tone={key.status === 'active' ? 'good' : 'neutral'}/> · Created {dates.fmtTime(key.created_at)}</p>
      {#if visibleToken}
        <SecretField value={visibleToken} readonly label="New API token" hint="Copy this token now. It is shown once."/>
        <button type="button" class="btn-secondary" onclick={() => token = null}>Hide token</button>
      {/if}
      <noscript>{#if form?.token}<p>Copy your new token now: <code>{form.token}</code></p>{/if}</noscript>
      <div class="personal-key-row">
        <AdminForm compact action="?/updateKey" label="Personal API key" pending={pending === 'key'} disabled={blocked || key.status === 'revoked' || !!confirmation || deleteOpen}
          enhance={node=>enhance(node,submit('key'))}
          feedback={!confirmation && !deleteOpen && form?.section === 'key' ? {kind:form.error ? 'invalid' : 'success',message:form.error || form.message || ''} : undefined}>
          <div class="personal-key-fields">
            <div class="personal-key-name"><TextField name="label" label="Key name" bind:value={keyName} maxlength={120}/></div>
            <div class="personal-key-active"><CheckboxField name="active" label="Active" bind:checked={keyActive}/></div>
          </div>
        </AdminForm>
        <ButtonGroup label="Personal API key actions" align="start">
          <button type="button" class="btn-secondary" disabled={blocked || key.status === 'revoked'} onclick={() => confirm('roll')}>Roll</button>
          <button type="button" class="btn-secondary" data-tone="danger" bind:this={deleteTrigger} disabled={blocked} onclick={() => confirm('delete')}>Delete</button>
        </ButtonGroup>
      </div>
      {#if confirmation}
        <SubPanel title="Roll personal API key">
          {#snippet actions()}
            <ButtonGroup label="Cancel key change" align="start">
              <button type="button" class="btn-secondary" disabled={!!pending} onclick={() => confirmation = null}>Cancel</button>
            </ButtonGroup>
          {/snippet}
          <p>Rolling the key immediately invalidates its current token.</p>
          <AdminForm action="?/rollKey" label="Confirm personal API key change" pending={pending === 'key'} disabled={blocked}
            enhance={node=>enhance(node,submit('key'))} submitLabel="Confirm roll"
            feedback={form?.section === 'key' ? {kind:form.error ? 'invalid' : 'success',message:form.error || form.message || ''} : undefined}>
            <input type="hidden" name="confirm" value="roll"/>
          </AdminForm>
        </SubPanel>
      {/if}
      {#if deleteOpen}
        <AdminEdit label="Delete personal API key" title="Delete personal API key" bind:open={deleteOpen} triggerElement={deleteTrigger}
          submitLabel="Confirm deletion" pendingLabel="Deleting…">
          {#snippet trigger()}{/snippet}
          <p>Deleting this key immediately stops requests using it.</p>
          <AdminForm action="?/deleteKey" label="Confirm personal API key deletion" pending={pending === 'key'} disabled={blocked}
            enhance={node=>enhance(node,submit('key'))} feedback={deleteFeedback}>
            <input type="hidden" name="confirm" value="delete"/>
          </AdminForm>
        </AdminEdit>
      {/if}
      <noscript>
        <form method="POST" action="?/rollKey"><CheckboxField name="confirm" value="roll" label="Invalidate the current token and roll this key" required disabled={data.demoMode || key.status === 'revoked'}/><button type="submit" disabled={data.demoMode || key.status === 'revoked'}>Confirm roll</button></form>
        <form method="POST" action="?/deleteKey"><CheckboxField name="confirm" value="delete" label="Delete this personal API key" required disabled={data.demoMode}/><button type="submit" disabled={data.demoMode}>Confirm deletion</button></form>
      </noscript>
    {:else}
      <div class="personal-key-row">
        <AdminForm compact action="?/createKey" label="Personal API key" pending={pending === 'key'} disabled={blocked}
          enhance={node=>enhance(node,submit('key'))}
          feedback={form?.section === 'key' ? {kind:form.error ? 'invalid' : 'success',message:form.error || form.message || ''} : undefined}>
          <div class="personal-key-fields">
            <div class="personal-key-name"><TextField name="label" label="Key name" bind:value={keyName} maxlength={120}/></div>
          </div>
        </AdminForm>
      </div>
    {/if}
  </Panel>
</div>

<style>
  .account-settings { display: grid; gap: var(--layout-gap, 20px); }
  form { display: grid; gap: var(--space-3); }
  p { font-size: var(--font-size-ui); color: var(--muted); }
  code { overflow-wrap: anywhere; }
  .personal-key-row { display: flex; align-items: flex-end; flex-wrap: wrap; gap: var(--space-3); }
  .personal-key-row :global(form.compact) { display: flex; flex: 1 1 24rem; align-items: flex-end; flex-wrap: wrap; min-width: 0; gap: var(--space-3); }
  .personal-key-row :global(form.compact > fieldset) { flex: 1; min-width: 0; }
  .personal-key-row > :global(.button-group) { width: auto; }
  .personal-key-fields { display: flex; align-items: flex-end; flex-wrap: wrap; gap: var(--space-3); min-width: 0; }
  .personal-key-name { flex: 1 1 14rem; min-width: 0; }
  .personal-key-active { display: flex; align-items: center; min-height: var(--control-height); }
  .personal-key-active :global(label) { align-items: center; }
  .personal-key-active :global(input) { margin-block-start: 0; }
</style>
