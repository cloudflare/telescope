import { runAdminMutation, hasAdminConfirmation, type AdminMutationResult } from './admin-action.ts';
import { resolveAdminList, updateAdminParams } from './admin-query.ts';
import type { AdminListPage } from './admin-list.ts';

export type PlatformKeyKind = 'ingest' | 'rum' | 'api';
export type PlatformKeyOperation = 'create' | 'edit' | 'status' | 'roll' | 'revoke';
export interface PlatformKey {
  id: string; name: string; status: 'active' | 'disabled' | 'revoked'; created_at: string;
  type?: 'Organization'; role?: 'view' | 'operator' | 'admin'; owner_username?: null;
  requireAnalyticsConsent?: boolean;
}
export interface PlatformKeyValues {
  id: string; name: string; role: string; status: string; organizationId: string;
  hasName: boolean; hasRole: boolean; hasStatus: boolean; confirmation: string;
  requireAnalyticsConsent: boolean; hasRequireAnalyticsConsent: boolean;
}
export interface PlatformKeyChange {
  kind: PlatformKeyKind; organizationId: string; key: PlatformKey; token?: string;
}
/** Action results are the only source for one-time secrets, scoped to the current inventory. */
export function revealPlatformKey(value: {operation:string;kind:PlatformKeyKind;organizationId:string;feedback:{kind:string};data?:PlatformKeyChange} | null | undefined,
  kind:PlatformKeyKind, organizationId:string): PlatformKeyChange | null {
  return value?.feedback.kind === 'success' && ['create','roll'].includes(value.operation) &&
    value.kind === kind && value.organizationId === organizationId && value.data?.kind === kind &&
    value.data.organizationId === organizationId && value.data.key.status !== 'revoked' && value.data.token ? value.data : null;
}
export const PLATFORM_KEY_KINDS = [{value:'ingest',label:'Ingest'}, {value:'rum',label:'RUM'}, {value:'api',label:'API'}] as const;
export const INGEST_ENDPOINT = 'https://ingest.corridora.ai';
export const RUM_SCRIPT_URL = 'https://rum.corridora.ai/corridora-rum.js';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string,unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function invalid(message: string, status = 400): never { throw Object.assign(new Error(message), {status}); }
const text = (form: FormData, name: string) => typeof form.get(name) === 'string' ? String(form.get(name)) : '';
export const platformKeyPath = (kind: PlatformKeyKind) => kind === 'api' ? 'platform/api-keys' : 'platform/keys';

/** The established aliases use type; kind remains a supported legacy bookmark. */
export function selectedPlatformKeyKind(params: URLSearchParams): PlatformKeyKind | null {
  const types = params.getAll('type'), kinds = params.getAll('kind');
  if (types.length > 1 || kinds.length > 1 || types.length && kinds.length && types[0] !== kinds[0]) return null;
  const value = types[0] ?? kinds[0] ?? 'ingest';
  return PLATFORM_KEY_KINDS.some(kind => kind.value === value) ? value as PlatformKeyKind : null;
}
export function platformKeyKindHref(kind: PlatformKeyKind, current: URLSearchParams, pathname = '/platform/keys'): string {
  const params = updateAdminParams(current, 'filter', {type:kind,kind:null});
  return `${pathname}?${params}`;
}
export function platformKeyConfirmation(kind: PlatformKeyKind, operation: 'roll' | 'revoke', id: string, organizationId: string): string {
  return `${operation}:${kind}:${organizationId}:${id}`;
}

/** Expose metadata only, even if a future API accidentally includes secret fields. */
export function adaptPlatformKey(value: unknown, kind: PlatformKeyKind): PlatformKey {
  const demoId = kind === 'api' ? /^demo-api-key-[1-9]\d*$/ : /^demo-ingest-key-[1-9]\d*$/;
  if (!object(value) || typeof value.id !== 'string' || !(uuid.test(value.id) || demoId.test(value.id)) ||
    !['active','disabled','revoked'].includes(String(value.status)) ||
    typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at))) invalid('The key API returned invalid metadata.', 502);
  const base = { id:value.id, status:value.status as PlatformKey['status'], created_at:value.created_at };
  if (kind === 'api') {
    if (typeof value.name !== 'string' || value.type !== 'Organization' ||
      !['view','operator','admin'].includes(String(value.role))) invalid('The organization API key response is invalid.', 502);
    return {...base,name:value.name,type:'Organization',role:value.role as PlatformKey['role'],owner_username:null};
  }
  if (value.purpose !== undefined && value.purpose !== 'ingest' && value.purpose !== 'rum') invalid('The ingest key purpose is invalid.',502);
  if ((value.purpose === 'rum') !== (kind === 'rum')) invalid('The key API returned another key type.',502);
  const name = kind === 'rum' ? value.service_name : value.label;
  if (!(name == null || typeof name === 'string')) invalid('The ingest key name is invalid.',502);
  if (kind === 'rum' && value.require_analytics_consent !== undefined && typeof value.require_analytics_consent !== 'boolean') invalid('The RUM consent setting is invalid.',502);
  return {...base,name:typeof name === 'string' ? name : '',
    ...(kind === 'rum' ? {requireAnalyticsConsent:value.require_analytics_consent !== false} : {})};
}
export function adaptPlatformKeys(value: unknown, kind: PlatformKeyKind): PlatformKey[] {
  if (!object(value) || !Array.isArray(value.keys)) invalid('The key inventory is unavailable.',502);
  const values = value.keys.filter(row => {
    if (!object(row)) invalid('The key inventory contains invalid metadata.',502);
    if (kind === 'api') return row.type !== 'Personal';
    return kind === 'rum' ? row.purpose === 'rum' : row.purpose !== 'rum';
  });
  const keys = values.map(row => adaptPlatformKey(row,kind));
  if (new Set(keys.map(key => key.id.toLowerCase())).size !== keys.length) invalid('The key inventory contains repeated records.',502);
  return keys;
}
export function paginatePlatformKeys(keys: PlatformKey[], params: URLSearchParams, defaultLimit = 25): AdminListPage<PlatformKey> {
  const {limit,offset} = resolveAdminList(params,{defaultLimit});
  return {rows:keys.slice(offset,offset+limit),meta:{limit,offset,total:keys.length,hasMore:offset+limit<keys.length && offset+limit<=100_000}};
}
export function readPlatformKeyValues(form: FormData, kind: PlatformKeyKind, operation: PlatformKeyOperation) {
  const activePresent = operation === 'edit' && form.has('active_present');
  const consentPresent = kind === 'rum' && form.has('require_analytics_consent_present');
  const nameField = form.has('name') ? 'name' : kind === 'rum' ? 'service' : 'label';
  const values: PlatformKeyValues = {id:(text(form,'id') || text(form,'key_id')).trim(),name:text(form,nameField),role:text(form,'role'),
    status:activePresent ? form.get('active') === 'true' ? 'active' : 'disabled' : text(form,'status'),
    organizationId:text(form,'organization_id'),hasName:form.has(nameField),hasRole:form.has('role'),
    hasStatus:activePresent || form.has('status'),confirmation:text(form,'confirm'),
    requireAnalyticsConsent:kind !== 'rum' || !consentPresent && !form.has('require_analytics_consent') || form.get('require_analytics_consent') === 'true',
    hasRequireAnalyticsConsent:kind === 'rum' && (consentPresent || form.has('require_analytics_consent'))};
  let error: string | undefined;
  if (!uuid.test(values.organizationId)) error = 'Reload this organization before changing its keys.';
  else if (operation !== 'create' && !uuid.test(values.id)) error = 'Choose a valid credential.';
  else if (activePresent && (form.get('active_present') !== '1' || form.has('active') && form.get('active') !== 'true')) error = 'Choose a valid Active setting.';
  else if (kind === 'rum' && (consentPresent && form.get('require_analytics_consent_present') !== '1' ||
    form.has('require_analytics_consent') && !['true','false'].includes(text(form,'require_analytics_consent')))) error = 'Choose a valid analytics consent setting.';
  else if (operation === 'create' || operation === 'edit') {
    const max = kind === 'rum' ? 80 : 120;
    if ((kind !== 'ingest' && (operation === 'create' || kind !== 'api' || values.hasName)) && !values.name.trim()) error = kind === 'rum' ? 'Service name is required.' : 'Name is required.';
    else if (values.name.length > max) error = `Key name must be ${max} characters or fewer.`;
    else if (kind === 'api' && (operation === 'create' || values.hasRole) && !['view','operator','admin'].includes(values.role)) error = 'Choose a valid authorization role.';
    else if (operation === 'edit' && kind === 'api' && !values.hasName && !values.hasRole && !values.hasStatus) error = 'Choose a name, role, or Active setting to update.';
  }
  if (!error && (operation === 'status' || values.hasStatus) && !['active','disabled'].includes(values.status)) error = 'Choose active or disabled status.';
  if (!error && (operation === 'roll' || operation === 'revoke') && !hasAdminConfirmation(form,platformKeyConfirmation(kind,operation,values.id,values.organizationId))) error = 'Confirm this change for the selected credential and organization.';
  return {values,error};
}

export async function mutatePlatformKey(options: {
  kind: PlatformKeyKind; operation: PlatformKeyOperation; organizationId:string;
  authorize():void | Promise<void>; form:FormData | (()=>Promise<FormData>); signal?:AbortSignal;
  request(path:string,init?:{method?:string;body?:Record<string,unknown>;signal?:AbortSignal}):Promise<unknown>;
}): Promise<AdminMutationResult<PlatformKeyValues,PlatformKeyChange>> {
  const {kind,operation,organizationId} = options;
  return runAdminMutation({authorize:options.authorize,signal:options.signal,
    read:()=>typeof options.form === 'function' ? options.form() : Promise.resolve(options.form),
    validate:form=>{
      const parsed = readPlatformKeyValues(form,kind,operation);
      return {...parsed,error:parsed.error ?? (parsed.values.organizationId !== organizationId ? 'The selected organization changed. Reload before changing keys.' : undefined)};
    },
    save:async (values,signal)=>{
      const path = platformKeyPath(kind);
      const keys = adaptPlatformKeys(await options.request(path,{signal}),kind);
      const current = keys.find(key=>key.id.toLowerCase() === values.id.toLowerCase());
      if (operation !== 'create') {
        if (!current) invalid('Credential not found in this key inventory.',404);
        if (current.status === 'revoked') invalid('Revoked credentials cannot be changed.',409);
      }
      let response: unknown;
      const name = values.name.trim();
      if (operation === 'create') response = await options.request(path,{method:'POST',signal,body:kind === 'api' ? {name,role:values.role} : kind === 'rum' ? {label:name,purpose:'rum',service_name:name,require_analytics_consent:values.requireAnalyticsConsent} : {label:name || null}});
      else if (operation === 'roll' || operation === 'revoke') response = await options.request(`${path}/${encodeURIComponent(values.id)}/${operation}`,{method:'POST',signal});
      else {
        const body = operation === 'status' ? {status:values.status} : {
          ...(kind === 'api' ? {...(values.hasName ? {name} : {}),...(values.hasRole ? {role:values.role} : {})} : kind === 'rum' ? {service_name:name,
            ...(values.hasRequireAnalyticsConsent ? {require_analytics_consent:values.requireAnalyticsConsent} : {})} : {label:name}),
          ...(values.hasStatus ? {status:values.status} : {})};
        response = await options.request(`${path}/${encodeURIComponent(values.id)}`,{method:'PATCH',body,signal});
      }
      if (!object(response)) invalid('The key API did not confirm the change.',502);
      if (operation === 'create' || operation === 'roll') {
        const key = adaptPlatformKey(response.key,kind);
        if (operation === 'roll' && key.id.toLowerCase() !== values.id.toLowerCase() ||
          !uuid.test(key.id) || key.status !== 'active' || typeof response.token !== 'string' || !response.token || response.token.length > 4096 ||
          operation === 'create' &&
          (key.name !== name || kind === 'api' && key.role !== values.role || kind === 'rum' && key.requireAnalyticsConsent !== values.requireAnalyticsConsent)) invalid('The key API did not return the replacement credential.',502);
        return {kind,organizationId,key,token:response.token};
      }
      if (operation === 'revoke') {
        if (typeof response.id !== 'string' || response.id.toLowerCase() !== values.id.toLowerCase() || response.status !== 'revoked' && response.revoked !== true) invalid('The key API did not confirm revocation.',502);
        return {kind,organizationId,key:{...current!,status:'revoked'}};
      }
      if (!object(response.key) || typeof response.key.id !== 'string' || response.key.id.toLowerCase() !== values.id.toLowerCase()) invalid('The key API did not confirm the updated key.',502);
      if ((values.hasStatus || operation === 'status') && response.key.status !== values.status ||
        operation === 'edit' && (kind !== 'api' || values.hasName) && response.key[kind === 'api' ? 'name' : kind === 'rum' ? 'service_name' : 'label'] !== name ||
        operation === 'edit' && kind === 'api' && values.hasRole && response.key.role !== values.role ||
        operation === 'edit' && kind === 'rum' && values.hasRequireAnalyticsConsent && response.key.require_analytics_consent !== values.requireAnalyticsConsent) invalid('The key API returned a different credential update.',502);
      return {kind,organizationId,key:{...current!,...(operation === 'edit' && (kind !== 'api' || values.hasName) ? {name} : {}),
        ...(kind === 'api' && values.hasRole ? {role:values.role as PlatformKey['role']} : {}),
        ...(operation === 'edit' && kind === 'rum' && values.hasRequireAnalyticsConsent ? {requireAnalyticsConsent:values.requireAnalyticsConsent} : {}),
        ...(values.hasStatus || operation === 'status' ? {status:values.status as PlatformKey['status']} : {})}};
    },
    successMessage:operation === 'create' ? 'Key created. Copy the secret now; it is shown only once.' : operation === 'roll' ? 'Key rolled. The previous secret no longer works.' : operation === 'revoke' ? 'Key revoked permanently.' : 'Key updated.',
  });
}
export function rumInstallationTag(token: string, service: string): string {
  const attribute = (value:string)=>value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return `<script src="${RUM_SCRIPT_URL}?ckid=${encodeURIComponent(token)}" data-endpoint="${INGEST_ENDPOINT}" data-service="${attribute(service)}" data-consent="pending" defer></`+'script>';
}
