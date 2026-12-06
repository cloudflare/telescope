<script lang="ts">
  import { untrack, onDestroy } from 'svelte';
  import { afterNavigate, goto } from '$app/navigation';
  import { page } from '$app/state';
  import AdminList from '../../../src/lib/contracts/components/AdminList.svelte';
  import AdminForm from '../../../src/lib/contracts/components/AdminForm.svelte';
  import AdminEdit from '../../../src/lib/contracts/components/AdminEdit.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  import Tabs from '@corridora/design-system/components/Tabs.svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import { useDateFormatting } from '@corridora/design-system/date-format-context.ts';
  import { adminFormEnhancer } from '../host/admin-forms.ts';
  import { updateAdminParams } from '../host/admin-query.ts';
  import { PLATFORM_KEY_KINDS, INGEST_ENDPOINT, RUM_SCRIPT_URL, platformKeyKindHref, platformKeyConfirmation, rumInstallationTag, revealPlatformKey,
    type PlatformKey, type PlatformKeyChange } from '../host/platform-keys.ts';
  import type { TableColumn, TableAction } from '@corridora/design-system/types.ts';
  import type { ApiKeysPageProps } from './api-keys.ts';
  let { data, form = null, pathname = '/platform/keys', allowedKinds, pageTitle = 'Keys — Corridora' }: ApiKeysPageProps = $props();
  const dates = useDateFormatting();
  const availableKinds = $derived(PLATFORM_KEY_KINDS.filter(kind=>!allowedKinds || allowedKinds.includes(kind.value)));
  const tabs = $derived(availableKinds.map(kind=>({id:kind.value,label:kind.label})));
  const kindAllowed = $derived(availableKinds.some(kind=>kind.value === data.kind));
  const scope = $derived(`${pathname}:${data.kind}:${data.organizationId}`);
  const feedback = $derived(form?.kind === data.kind && form?.organizationId === data.organizationId ? form : null);
  const manageable = (key: PlatformKey) => data.canEdit && key.status !== 'revoked';
  let pending = $state(false);
  let editorKey = $state<PlatformKey | null>(untrack(()=>feedback?.operation === 'edit'
    ? data.resource.data?.rows.find(key=>key.id === feedback.values?.id) ?? null : null));
  let editorOpen = $state(untrack(()=>feedback?.feedback.kind !== 'success' &&
    (feedback?.operation === 'create' || feedback?.operation === 'edit' && !!editorKey)));
  let editorTrigger = $state<HTMLElement>();
  let changeKey = $state<PlatformKey | null>(untrack(()=>feedback?.operation === 'roll' || feedback?.operation === 'revoke'
    ? data.resource.data?.rows.find(key=>key.id === feedback.values?.id) ?? null : null));
  let changeOperation = $state<'roll' | 'revoke'>(untrack(()=>feedback?.operation === 'revoke' ? 'revoke' : 'roll'));
  let changeOpen = $state(untrack(()=>!!changeKey && feedback?.feedback.kind !== 'success'));
  let changeTrigger = $state<HTMLElement>();
  let createName = $state(untrack(()=>feedback?.operation === 'create' ? feedback.values?.name ?? '' : ''));
  let createRole = $state(untrack(()=>feedback?.operation === 'create' ? feedback.values?.role ?? 'view' : 'view'));
  let createRequireAnalyticsConsent = $state(untrack(()=>feedback?.operation === 'create' ? feedback.values?.requireAnalyticsConsent ?? true : true));
  const initialEdit = untrack(()=>{
    const failed = feedback?.operation === 'edit' && feedback.values?.id === editorKey?.id ? feedback.values : null;
    return {name:failed?.name ?? editorKey?.name ?? '',role:failed?.role ?? editorKey?.role ?? 'view',status:failed?.status || editorKey?.status || 'active',
      requireAnalyticsConsent:failed?.requireAnalyticsConsent ?? editorKey?.requireAnalyticsConsent ?? true};
  });
  let editName = $state(initialEdit.name), editRole = $state(initialEdit.role), editStatus = $state(initialEdit.status);
  let editRequireAnalyticsConsent = $state(initialEdit.requireAnalyticsConsent);
  function revealedFromForm(): PlatformKeyChange | null {
    return revealPlatformKey(feedback as Parameters<typeof revealPlatformKey>[0],data.kind,data.organizationId);
  }
  let revealed = $state<PlatformKeyChange|null>(untrack(revealedFromForm));
  let previousForm = untrack(()=>form), previousScope = untrack(()=>scope);
  $effect(()=>{
    if (previousScope !== scope) {
      previousScope = scope; previousForm = form; revealed = null; createName = ''; createRole = 'view'; createRequireAnalyticsConsent = true;
      editorOpen = false; editorKey = null; changeOpen = false; changeKey = null;
    } else if (previousForm !== form) {
      previousForm = form; revealed = revealedFromForm();
      if (feedback?.feedback.kind !== 'success' && feedback?.values) {
        const values = feedback.values;
        if (feedback.operation === 'create') {
          createName = values.name; createRole = values.role || 'view'; createRequireAnalyticsConsent = values.requireAnalyticsConsent ?? true; editorKey = null; editorOpen = true;
        } else if (feedback.operation === 'edit') {
          const key = data.resource.data?.rows.find(key=>key.id === values.id);
          if (key) {
            editorKey = key; editName = values.name; editRole = values.role || key.role || 'view';
            editStatus = values.status || key.status; editRequireAnalyticsConsent = values.requireAnalyticsConsent ?? key.requireAnalyticsConsent ?? true; editorOpen = true;
          }
        }
      }
    }
  });
  afterNavigate(({from})=>{ if (from) { revealed = null; editorOpen = false; changeOpen = false; } });
  onDestroy(()=>{revealed=null;});
  const enhance = adminFormEnhancer({blocked:()=>pending || !data.canEdit,pending:value=>pending=value,onSuccess:result=>{
    editorOpen=false;changeOpen=false;
    if (result?.operation === 'create') {createName='';createRole='view';createRequireAnalyticsConsent=true;}
  }});
  function openEditor(key: PlatformKey | null = null) {
    if (pending || !data.canEdit || key && !manageable(key)) return;
    editorTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    editorKey = key;
    if (key) {editName=key.name;editRole=key.role ?? 'view';editStatus=key.status;editRequireAnalyticsConsent=key.requireAnalyticsConsent ?? true;}
    editorOpen = true;
  }
  function openChange(key: PlatformKey, operation: 'roll' | 'revoke') {
    if (pending || !manageable(key)) return;
    changeTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    changeKey = key; changeOperation = operation; changeOpen = true;
  }
  const rowActions = $derived<TableAction<PlatformKey>[]>(data.canEdit ? [
    {id:'edit',label:'Edit',disabled:key=>pending || !manageable(key),onClick:key=>openEditor(key)},
    {id:'roll',label:'Roll',disabled:key=>pending || !manageable(key),onClick:key=>openChange(key,'roll')},
    {id:'revoke',label:'Revoke',tone:'danger',disabled:key=>pending || !manageable(key),onClick:key=>openChange(key,'revoke')},
  ] : []);
  const columns = $derived<TableColumn<PlatformKey>[]>([
    {key:'name',label:data.kind === 'rum' ? 'Application' : 'Name',format:(_value,key)=>name(key)},
    {key:'status',label:'Status'}, {key:'created_at',label:'Created',format:value=>dates.fmtTime(String(value))},
    ...(data.kind === 'api' ? [{key:'role',label:'Authorization'}] as TableColumn<PlatformKey>[] : []),
    ...(data.kind === 'rum' ? [{key:'requireAnalyticsConsent',label:'Require analytics consent',format:value=>value === false ? 'Off' : 'On'}] as TableColumn<PlatformKey>[] : []),
  ]);
  function action(operation:string) {
    const params=updateAdminParams(page.url.searchParams,'refresh',{type:data.kind,kind:null});
    return `${pathname}?/${operation}${params.size ? `&${params}` : ''}`;
  }
  const name = (key:PlatformKey)=>key.name || 'Unnamed ingest key';
  function selectKind(id: string) {
    const kind = availableKinds.find(kind=>kind.value === id);
    if (kind) void goto(platformKeyKindHref(kind.value,page.url.searchParams,pathname), {noScroll:true,keepFocus:true});
  }
</script>
<svelte:head><title>{pageTitle}</title></svelte:head>
{#if kindAllowed}
<Tabs {tabs} value={data.kind} label="Key types" onchange={selectKind}>
  {#snippet panel(tab)}
  {#if tab.id === data.kind}
  <div class="keys-admin">
  {#if feedback}<AuthFeedback message={feedback.feedback.message} tone={feedback.feedback.kind === 'success' ? 'success' : 'error'}/>{/if}
  {#if !data.canEdit}<p>Keys are read-only in this session.</p>{/if}
  {#if revealed?.token && revealed.kind === data.kind && revealed.organizationId === data.organizationId}
    <Panel title="One-time key" subtitle="Copy this secret now. It cannot be retrieved again.">
      <TextField label="Key secret" readonly value={revealed.token} copyable/>
      {#if data.kind === 'rum'}<pre><code>{rumInstallationTag(revealed.token,revealed.key.name)}</code></pre>{/if}
      <button type="button" class="btn-secondary" onclick={()=>revealed=null}>Dismiss secret</button>
    </Panel>
  {/if}
  {#key scope}
  <AdminList label={data.kind === 'api' ? 'Organization API keys' : data.kind === 'rum' ? 'RUM applications' : 'Ingest keys'} resource={data.resource} {columns}
    {pathname} params={page.url.searchParams} rowKey={key=>key.id} rowLabel={name}
    showFiltering={false} showPagination={false} actions={rowActions}>
    {#snippet headerActions()}
      {#if data.canEdit}
        <AdminEdit label={data.kind === 'rum' ? 'Add RUM application' : 'Add key'}
          title={editorKey ? 'Edit key' : data.kind === 'rum' ? 'Add RUM application' : data.kind === 'api' ? 'Create organization API key' : 'Create ingest key'}
          bind:open={editorOpen} triggerElement={editorTrigger}>
          {#snippet trigger()}
            <button type="button" class="btn-secondary btn-sm" disabled={pending} aria-haspopup="dialog" aria-expanded={editorOpen && !editorKey}
              onclick={()=>openEditor()}>{data.kind === 'rum' ? 'Add RUM application' : 'Add key'}</button>
          {/snippet}
          {#if editorKey}
            <AdminForm action={action('edit')} label={`Edit ${name(editorKey)}`} {pending} {enhance}
              disabled={!manageable(editorKey)} hiddenFields={{id:editorKey.id,organization_id:data.organizationId}} submitLabel="Save"
              feedback={feedback?.operation === 'edit' && feedback.values?.id === editorKey.id ? feedback.feedback : null}>
              <TextField name="name" label={data.kind === 'rum' ? 'Service name' : data.kind === 'ingest' ? 'Label (optional)' : 'Name'} bind:value={editName} required={data.kind !== 'ingest'} maxlength={data.kind === 'rum' ? 80 : 120}/>
              {#if data.kind === 'rum'}
                <input type="hidden" name="require_analytics_consent_present" value="1"/>
                <CheckboxField name="require_analytics_consent" value="true" label="Require Analytics Consent" variant="switch" bind:checked={editRequireAnalyticsConsent}
                  hint="Wait for analytics consent before collecting RUM data. Turn off to collect without consent management."/>
              {/if}
              {#if data.kind === 'api'}<SelectField name="role" label="Authorization role" bind:value={editRole} options={[{value:'view',label:'View'},{value:'operator',label:'Operator'},{value:'admin',label:'Admin'}]}/>{/if}
              <SelectField name="status" label="Status" bind:value={editStatus} options={[{value:'active',label:'Active'},{value:'disabled',label:'Disabled'}]}/>
            </AdminForm>
          {:else}
            <AdminForm action={action('create')} label="Create key" {pending} {enhance} hiddenFields={{organization_id:data.organizationId}} submitLabel="Save"
              feedback={feedback?.operation === 'create' ? feedback.feedback : null}>
              <TextField name="name" label={data.kind === 'rum' ? 'Service name' : data.kind === 'ingest' ? 'Label (optional)' : 'Name'} bind:value={createName} required={data.kind !== 'ingest'} maxlength={data.kind === 'rum' ? 80 : 120}/>
              {#if data.kind === 'rum'}
                <input type="hidden" name="require_analytics_consent_present" value="1"/>
                <CheckboxField name="require_analytics_consent" value="true" label="Require Analytics Consent" variant="switch" bind:checked={createRequireAnalyticsConsent}
                  hint="Wait for analytics consent before collecting RUM data. Turn off to collect without consent management."/>
              {/if}
              {#if data.kind === 'api'}<SelectField name="role" label="Authorization role" bind:value={createRole} options={[{value:'view',label:'View'},{value:'operator',label:'Operator'},{value:'admin',label:'Admin'}]}/>{/if}
            </AdminForm>
          {/if}
        </AdminEdit>
      {/if}
    {/snippet}
  </AdminList>
  {/key}
  {#if data.canEdit}
    <AdminEdit label="Confirm key change" title={changeOperation === 'roll' ? 'Roll key' : 'Revoke key'} bind:open={changeOpen} triggerElement={changeTrigger}>
      {#snippet trigger()}<span></span>{/snippet}
      {#if changeKey}
        <p>{changeOperation === 'roll' ? `Replace the secret for ${name(changeKey)}? The previous secret stops working immediately.` : `Permanently revoke ${name(changeKey)}? This key cannot be re-enabled.`}</p>
        <AdminForm action={action(changeOperation)} label={`${changeOperation === 'roll' ? 'Roll' : 'Revoke'} ${name(changeKey)}`} {pending} {enhance}
          disabled={!manageable(changeKey)} submitLabel="Save"
          hiddenFields={{id:changeKey.id,organization_id:data.organizationId,confirm:platformKeyConfirmation(data.kind,changeOperation,changeKey.id,data.organizationId)}}
          feedback={feedback?.operation === changeOperation && feedback.values?.id === changeKey.id ? feedback.feedback : null}>
          {#snippet children()}{/snippet}
        </AdminForm>
      {/if}
    </AdminEdit>
  {/if}
  {#if data.kind !== 'api'}
    <Panel title={data.kind === 'rum' ? 'Browser RUM setup' : 'OTLP ingest setup'}>
      {#if data.kind === 'rum'}<p>Create one key per browser service, copy its generated tag, and install it before <code>&lt;/head&gt;</code> on every page. Browser ingest keys are intentionally public.</p>
        <p>Require Analytics Consent is on by default. When enabled, connect your consent platform to <code>window.CorridoraRum.setConsent('granted')</code> after a current grant and <code>setConsent('denied')</code> on rejection or withdrawal. Forward changes from other tabs and expired choices; missing choices stay pending.</p>
        <p>Turn off Require Analytics Consent to collect RUM data without consent management. Changes apply on the next page load using the existing installation tag.</p>
        <p>Allow <code>{INGEST_ENDPOINT}</code> in CSP <code>connect-src</code> and <code>{new URL(RUM_SCRIPT_URL).origin}</code> in <code>script-src</code>. Console, user-action, DOM mutation and interaction capture are disabled in this release.</p>
      {:else}<pre><code>OTEL_EXPORTER_OTLP_ENDPOINT={INGEST_ENDPOINT}{'\n'}OTEL_EXPORTER_OTLP_HEADERS=X-CORRIDORA-KEY=YOUR_INGEST_KEY{'\n'}OTEL_SERVICE_NAME=your-service</code></pre>
        <p>Use OTLP/HTTP paths <code>/v1/traces</code>, <code>/v1/metrics</code>, and <code>/v1/logs</code>. Apply the same endpoint and header to the Collector's <code>otlphttp</code> exporter.</p>{/if}
      <p>Disabling a key is reversible. Revocation is permanent; ingest cache purge may take a few seconds.</p>
    </Panel>
  {/if}
  </div>
  {/if}
  {/snippet}
</Tabs>
{:else}
  <Panel title="Key type unavailable"><p>This key type is not available on this page.</p></Panel>
{/if}
<style>
  .keys-admin { display:grid;gap:var(--layout-gap,16px); }
  pre { margin:0;padding:var(--space-3);background:var(--surface-raised);white-space:pre-wrap;overflow-wrap:anywhere; }
</style>
