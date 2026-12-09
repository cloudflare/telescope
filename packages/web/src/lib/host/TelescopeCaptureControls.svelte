<script lang="ts">
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import TextAreaField from '@corridora/design-system/components/TextAreaField.svelte';
  import NumberField from '@corridora/design-system/components/NumberField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  import { TELESCOPE_CONNECTIONS, type TelescopeDeviceProfile } from './telescope-capture-options.ts';
  import type { TelescopeCaptureDraft } from './telescope-capture-controls.ts';
  let { draft = $bindable(), section, disabled = false, devices = [], illustrative = false }: {
    draft: TelescopeCaptureDraft; section: 'runs' | 'throttling' | 'requests' | 'browser' | 'scripting';
    disabled?: boolean; devices?: TelescopeDeviceProfile[]; illustrative?: boolean;
  } = $props();
</script>

<div class="capture-controls">
  {#if section === 'runs'}
    <NumberField hintDisplay="tooltip" label="Filmstrip frame rate" bind:value={draft.frameRate} min={1} max={60} unit="FPS" required {disabled}/>
    <CheckboxField hintDisplay="tooltip" label="Debug logging" bind:checked={draft.debug} {disabled} hint="Configuration credentials are excluded from debug logs."/>
  {:else if section === 'throttling'}
    <SelectField hintDisplay="tooltip" label="Device" bind:value={draft.device} {disabled}
      options={[{ value: '', label: 'Browser default' }, ...devices.map(device => ({ value: device.name, label: `${device.name} · ${device.width} × ${device.height}` }))]}
      hint={illustrative ? 'Illustrative Playwright profiles. Emulation does not use a physical device.' : 'Installed Playwright profiles. Safari uses WebKit on Linux; emulation does not use a physical device.'}/>
    <SelectField hintDisplay="tooltip" label="Browser Network profile" bind:value={draft.connectionType} {disabled}
      options={[{ value: '', label: 'No throttling' }, ...TELESCOPE_CONNECTIONS.map(value => ({ value, label: value.toUpperCase() }))]}
      hint="Chromium browser emulation. Host CPU and RAM budgets are managed by the location."/>
  {:else if section === 'requests'}
    <div class="request-fields">
      <fieldset>
        <legend>Request</legend>
        <div class="request-options">
          <CheckboxField hintDisplay="tooltip" label="Use HTTP auth" bind:checked={draft.authEnabled} {disabled}/>
          {#if draft.authEnabled}<div class="fields">
            <TextField hintDisplay="tooltip" label="HTTP username" bind:value={draft.username} {disabled} autocomplete="off"/>
            <TextField hintDisplay="tooltip" label="HTTP password" type="password" bind:value={draft.password} {disabled} autocomplete="new-password" revealable/>
            <TextField hintDisplay="tooltip" label="Authentication origin" bind:value={draft.authOrigin} {disabled} placeholder="Each target’s origin" hint="Leave blank to scope credentials to each bulk target’s origin."/>
          </div>{/if}
          <TextAreaField hintDisplay="tooltip" label="Headers (JSON)" bind:value={draft.headers} {disabled} placeholder={'{"Accept-Language":"en-US"}'} hint="Sent to the tested website. These are private settings."/>
          <TextAreaField hintDisplay="tooltip" label="Cookies (JSON)" bind:value={draft.cookies} {disabled} placeholder={'[{"name":"preference","value":"compact"}]'} hint="Omitted cookie scope uses each target URL."/>
          <TextAreaField hintDisplay="tooltip" label="Host overrides (JSON)" bind:value={draft.overrideHost} {disabled} placeholder={'{"www.example.com":"staging.example.org"}'} hint="Public DNS hostnames only. Managed address restrictions still apply."/>
        </div>
      </fieldset>
      <fieldset>
        <legend>Blocks</legend>
        <div class="request-options">
          <TextAreaField hintDisplay="tooltip" label="Domains" bind:value={draft.blockDomains} {disabled} hint="Exact hostnames to block, separated by commas or new lines."/>
          <TextAreaField hintDisplay="tooltip" label="URLs" bind:value={draft.block} {disabled} hint="Request URL substring matches to block, separated by commas or new lines."/>
        </div>
      </fieldset>
      <fieldset>
        <legend>Delays</legend>
        <div class="request-options">
          <TextAreaField hintDisplay="tooltip" label="Response delays (JSON)" bind:value={draft.delay} {disabled} placeholder={'{".css$":2000,".js$":5000}'} hint="Bounded regular expressions mapped to milliseconds, up to 30000. No regex groups or backreferences."/>
          <SelectField hintDisplay="tooltip" label="Delay method" bind:value={draft.delayUsing} {disabled} options={[{ value: 'continue', label: 'Continue · delay before request continues' }, { value: 'fulfill', label: 'Fulfill · delay delivering the fetched response' }]}/>
        </div>
      </fieldset>
    </div>
  {:else if section === 'browser'}
    <CheckboxField hintDisplay="tooltip" label="Disable JavaScript" bind:checked={draft.disableJS} {disabled}/>
    <TextField hintDisplay="tooltip" label="User Agent override" bind:value={draft.userAgent} {disabled} maxlength={2048}/>
    <TextField hintDisplay="tooltip" label="Append to browser User Agent" bind:value={draft.agentExtra} {disabled} maxlength={2048} hint="Takes precedence over the override. Tokens: %TESTID%, %RUN%, %CACHED%, %VERSION%."/>
    <TextAreaField hintDisplay="tooltip" label="Chrome flags" bind:value={draft.flags} {disabled} hint="Supported managed flags only, separated by commas or new lines: --disable-extensions, --disable-background-networking, --disable-renderer-backgrounding, --disable-background-timer-throttling, --disable-backgrounding-occluded-windows, --hide-scrollbars, --force-prefers-reduced-motion, --force-color-profile=srgb, --lang=en-US."/>
    <TextAreaField hintDisplay="tooltip" label="Firefox preferences (JSON)" bind:value={draft.firefoxPrefs} {disabled} placeholder={'{"network.trr.mode":2}'} hint="Firefox only. Supported preferences cover TRR mode, tracking protection, disk/memory cache, accepted languages and color scheme."/>
  {:else}
    <Panel title="Variables" variant="nested" subtitle="Script built-ins: %URL%, %HOST%, %ORIGIN%, %TEST_ID%. Use %% for a literal percent sign. Named parameters use %name%.">
      {#each draft.parameters as parameter, index}
        <div class="parameter">
          <TextField hintDisplay="tooltip" label="Parameter name" bind:value={parameter.name} {disabled} maxlength={64}/>
          <SelectField hintDisplay="tooltip" label="Parameter type" bind:value={parameter.type} {disabled} options={['string', 'number', 'boolean'].map(value => ({ value, label: value }))}/>
          <TextField hintDisplay="tooltip" label="Parameter value" type={parameter.secret ? 'password' : 'text'} bind:value={parameter.value} {disabled} maxlength={1024} autocomplete="off"/>
          <CheckboxField hintDisplay="tooltip" label="Secret value" bind:checked={parameter.secret} {disabled}/>
          <ButtonGroup label="Parameter actions" align="start" compact><button type="button" {disabled} onclick={() => draft.parameters.splice(index, 1)}>Remove parameter</button></ButtonGroup>
        </div>
      {/each}
      <ButtonGroup label="Add a parameter" align="start" compact><button type="button" disabled={disabled || draft.parameters.length >= 25} onclick={() => draft.parameters.push({ name: '', type: 'string', value: '', secret: false })}>Add parameter</button></ButtonGroup>
    </Panel>
    <Panel title="Custom metrics" variant="nested" subtitle="Collected after native measurements. Metric code runs only in the test browser, with a two-second deadline and a 16 KiB output limit per metric. No extra run units. Outputs remain private.">
      <CheckboxField hintDisplay="tooltip" label="Collect custom metrics" bind:checked={draft.metricsEnabled} {disabled}/>
      {#if draft.metricsEnabled}
        {#each draft.customMetrics as metric, index}
          <Panel title={`Metric ${index + 1}`} variant="nested">
            <div class="fields">
              <TextField hintDisplay="tooltip" label="Metric ID" bind:value={metric.id} {disabled} required maxlength={64}/>
              <TextField hintDisplay="tooltip" label="Metric name" bind:value={metric.name} {disabled} required maxlength={120}/>
              <NumberField hintDisplay="tooltip" label="Definition revision" bind:value={metric.revision} min={1} max={1000000} required {disabled}/>
              <SelectField hintDisplay="tooltip" label="Value type" bind:value={metric.type} {disabled} options={['number', 'boolean', 'string', 'json'].map(value => ({ value, label: value }))}/>
              <TextField hintDisplay="tooltip" label="Unit" bind:value={metric.unit} {disabled} maxlength={32} placeholder="Optional"/>
              <SelectField hintDisplay="tooltip" label="Collection" bind:value={metric.kind} {disabled} options={[{ value: 'user-timing', label: 'User Timing mark or measure' }, { value: 'page-value', label: 'Page property' }, { value: 'javascript', label: 'Browser JavaScript' }]}/>
              <SelectField hintDisplay="tooltip" label="Metric scope" bind:value={metric.scope} {disabled} options={[{ value: 'view', label: 'End of each view' }, { value: 'step', label: 'Each journey step' }]}/>
            </div>
            <TextAreaField hintDisplay="tooltip" label={metric.kind === 'javascript' ? 'Browser JavaScript (return a value)' : metric.kind === 'user-timing' ? 'Timing entry name' : 'Page property path'} bind:value={metric.source} {disabled} required maxlength={8192}
              hint={metric.kind === 'javascript' ? 'Use parameters.name for typed parameters. Network work and WPT data objects are unavailable. Example: return document.querySelectorAll("img").length;' : ''}/>
            <ButtonGroup label="Metric actions" align="start" compact><button type="button" {disabled} onclick={() => draft.customMetrics.splice(index, 1)}>Remove metric</button></ButtonGroup>
          </Panel>
        {/each}
        <ButtonGroup label="Add a metric" align="start" compact><button type="button" disabled={disabled || draft.customMetrics.length >= 20} onclick={() => draft.customMetrics.push({ id: `metric_${draft.customMetrics.length + 1}`, name: 'Custom metric', revision: 1, type: 'number', unit: '', kind: 'user-timing', source: '', scope: 'view' })}>Add metric</button></ButtonGroup>
      {/if}
    </Panel>
  {/if}
</div>

<style>
  .capture-controls, .parameter, .request-options { display: grid; gap: var(--space-4); min-width: 0; }
  .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); }
  .request-fields { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: var(--space-4); }
  fieldset { min-width: 0; margin: 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius); }
  legend { padding-inline: var(--space-1); color: var(--ink); font-size: var(--font-size-ui); font-weight: 600; }
  .parameter { border-block-end: 1px solid var(--line); padding-block: var(--space-3); }
  button { justify-self: start; }
  @media (max-width: 650px) { .fields { grid-template-columns: 1fr; } }
</style>
