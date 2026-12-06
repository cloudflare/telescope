<script lang="ts">
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import {USER_LANDING_PAGE_OPTIONS,USER_PAGE_SIZE_OPTIONS,USER_DEFAULT_LOOKBACK_OPTIONS,USER_DATE_FORMAT_OPTIONS,isUserDateFormat,isUserTimeZone,type UserPreferences} from '../user-preferences.ts';
  import {formatDateTime} from '@corridora/design-system/date-time.ts';
  let {value=$bindable(),organizations=[],disabled=false,landingOptions=USER_LANDING_PAGE_OPTIONS,landingHint=''}:
    {value:UserPreferences;organizations?:{id:string;name:string}[];disabled?:boolean;landingOptions?:{value:string;label:string}[];landingHint?:string}=$props();
  const zones=$derived([...new Set(['UTC',...Intl.supportedValuesOf('timeZone'),value.timezone])].map(zone=>({value:zone,label:zone})));
  const preview=$derived(formatDateTime('2026-11-24T17:06:09.000Z',value));
  const fields=$derived([
    {key:'default_tenant_id',label:'Default organization',options:[{value:'',label:'Choose automatically'},...organizations.map(item=>({value:item.id,label:item.name}))]},
    {key:'landing_page',label:'Landing page after sign-in',options:[...landingOptions]},
    {key:'page_size',label:'Default page size',options:USER_PAGE_SIZE_OPTIONS.map(size=>({value:String(size),label:`${size} rows`}))},
    {key:'default_lookback',label:'Default lookback',options:USER_DEFAULT_LOOKBACK_OPTIONS.map(range=>({value:range,label:range}))},
    {key:'row_click_mode',label:'Row selection',options:[{value:'expand',label:'Expand details in the table'},{value:'drawer',label:'Open a drawer'}]},
    {key:'timezone',label:'Timezone',options:zones},
    {key:'date_format',label:'Date format',options:USER_DATE_FORMAT_OPTIONS.map(format=>({value:format,label:format}))},
  ]);
  function update(key:string,next:string){value={...value,[key]:key==='page_size'?Number(next):key==='default_tenant_id'?next||null:next} as UserPreferences}
</script>
<div class="preference-fields">{#each fields as field (field.key)}
  <div class="preference-choice"><SelectField label={field.label} name={field.key} value={String(value[field.key as keyof UserPreferences]??'')} options={field.options} {disabled}
    hint={field.key==='landing_page'?landingHint:''}
    error={field.key==='timezone'&&!isUserTimeZone(value.timezone)?'Choose a named timezone.':field.key==='date_format'&&!isUserDateFormat(value.date_format)?'Choose a supported date format.':''}
    required={field.key!=='default_tenant_id'} onchange={next=>update(field.key,next)}/>
  </div>
{/each}</div>
<p class="preference-preview">Date preview: <output>{preview}</output> ({value.timezone}). Dates use a 24-hour clock.</p>
<style>
  .preference-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  .preference-choice {
    min-width: 0;
  }
  .preference-preview {
    margin: 12px 0 0;
    font-size: 11px;
    color: var(--muted);
    line-height: 1.6;
  }
  @media (max-width: 650px) {
    .preference-fields {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
