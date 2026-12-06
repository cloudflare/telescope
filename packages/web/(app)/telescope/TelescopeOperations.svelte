<script lang="ts">
  import { goto } from '$app/navigation';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import FormField from '@corridora/design-system/components/FormField.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import NumberField from '@corridora/design-system/components/NumberField.svelte';
  import CheckboxField from '@corridora/design-system/components/CheckboxField.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import FormActions from '@corridora/design-system/components/FormActions.svelte';
  import InlineDetails from '@corridora/design-system/components/InlineDetails.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import Icon from '@corridora/design-system/components/Icon.svelte';
  import type { TableColumn } from '@corridora/design-system/types.ts';
  import { dateTime, resultHref, statusTone } from './model.ts';
  import type { TelescopeAgent, TelescopeDelivery, TelescopeJob } from './model.ts';
  import { useTelescope } from './workspace.svelte.ts';

  let { view, jobId }: { view: 'run' | 'agents' | 'upload' | 'forwarding' | 'job'; jobId?: string } = $props();
  const workspace = useTelescope();
  const uid = $props.id();
  let feedback = $state('');
  let error = $state('');
  let url = $state('https://shop.example.com/');
  let name = $state('');
  let description = $state('');
  let agentId = $state('ams-desktop');
  let browser = $state('Chrome');
  let device = $state('Desktop');
  let timeout = $state<number | undefined>(60);
  let advanced = $state('{}');
  let showAdvanced = $state(false);
  const availableAgents = $derived(workspace.agents.filter(agent => agent.state === 'active' && agent.online && agent.browsers.length > 0));
  const selectedAgent = $derived(workspace.agents.find(agent => agent.id === agentId));
  const browserChoices = $derived((selectedAgent?.browsers ?? []).map(value => ({ value, label: value })));
  const agentChoices = $derived(availableAgents.map(agent => ({ value: agent.id, label: `${agent.name} · ${agent.location}` })));
  const job = $derived(workspace.jobs.find(item => item.id === jobId));
  const jobAgent = $derived(workspace.agents.find(agent => agent.id === job?.agentId));
  const jobCanStart = $derived(!!jobAgent && jobAgent.state === 'active' && jobAgent.online && jobAgent.browsers.includes(job?.browser ?? ''));
  let agentName = $state('');
  let agentLocation = $state('');
  let sampleCredential = $state('');
  let enrolledName = $state('');
  let confirmAgent = $state<{ id: string; action: 'drain' | 'activate' | 'revoke' } | null>(null);
  let confirmRevoke = $state(false);
  const confirmationAgent = $derived(workspace.agents.find(agent => agent.id === confirmAgent?.id));
  let selectedFile = $state<File | null>(null);
  let fileError = $state('');
  let dragActive = $state(false);
  let uploadName = $state('');
  let uploadDescription = $state('');
  let previewResultId = $state('');
  let fileInput: HTMLInputElement | undefined = $state();
  const dueDeliveries = $derived(workspace.deliveries.filter(delivery => delivery.state === 'pending'));

  const jobColumns: TableColumn<TelescopeJob>[] = [
    { key: 'name', label: 'Test', format: (_, row) => row.name || row.url },
    { key: 'browser', label: 'Browser' },
    { key: 'agentId', label: 'Agent', format: value => workspace.agents.find(agent => agent.id === value)?.name ?? 'Unavailable agent' },
    { key: 'state', label: 'Status' },
    { key: 'delivery', label: 'Result' },
    { key: 'createdAt', label: 'Created', format: value => dateTime(String(value)) },
  ];
  const agentColumns: TableColumn<TelescopeAgent>[] = [
    { key: 'name', label: 'Agent' },
    { key: 'location', label: 'Location' },
    { key: 'platform', label: 'Platform' },
    { key: 'state', label: 'Enrollment' },
    { key: 'online', label: 'Connection', format: value => value ? 'Online · sample' : 'Offline' },
    { key: 'browsers', label: 'Browsers', format: (_, row) => row.browsers.join(', ') || 'Awaiting connection' },
  ];
  const deliveryColumns: TableColumn<TelescopeDelivery>[] = [
    { key: 'resultId', label: 'Result', format: value => workspace.results.find(result => result.id === value)?.name ?? String(value) },
    { key: 'destination', label: 'Destination' },
    { key: 'state', label: 'Delivery' },
    { key: 'attempts', label: 'Attempts' },
    { key: 'updatedAt', label: 'Updated', format: value => dateTime(String(value)) },
  ];

  $effect(() => {
    const choices = selectedAgent?.browsers ?? [];
    if (!choices.includes(browser)) browser = choices[0] ?? '';
  });
  $effect(() => { view; jobId; feedback = ''; error = ''; });

  function selectAgent(value: string) {
    agentId = value;
    const capabilities = workspace.agents.find(agent => agent.id === value)?.browsers ?? [];
    if (!capabilities.includes(browser)) browser = capabilities[0] ?? '';
  }

  function parseAdvanced(): Record<string, unknown> {
    let parsed: unknown;
    try { parsed = JSON.parse(advanced || '{}'); }
    catch { throw new Error('Advanced options must be valid JSON.'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Advanced options must be a JSON object.');
    const options = parsed as Record<string, unknown>;
    const managed = ['url', 'browser', 'agentId', 'device', 'timeout', 'output', 'outputDir', 'upload', 'uploadUrl', 'script', 'scriptId', 'scriptHash', 'command', 'shell'];
    const invalid = Object.keys(options).find(key => managed.includes(key));
    if (invalid) throw new Error(`Set ${invalid} through the form when available. Output, upload, and script settings are managed by the service.`);
    return options;
  }

  function submitRun(event: SubmitEvent) {
    event.preventDefault(); error = ''; feedback = '';
    try {
      const target = new URL(url.trim());
      if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Enter an HTTP or HTTPS URL.');
      if (!selectedAgent || selectedAgent.state !== 'active' || !selectedAgent.online) throw new Error('Choose an active, online sample agent.');
      if (!selectedAgent.browsers.includes(browser)) throw new Error('Choose a browser supported by this agent.');
      if (!timeout || !Number.isInteger(timeout) || timeout < 1 || timeout > 300) throw new Error('Timeout must be a whole number from 1 to 300 seconds.');
      const options = parseAdvanced();
      const queued = workspace.queueRun({ name: name.trim() || `${target.hostname} · ${browser}`, url: target.href, description: description.trim(), agentId, browser, device, timeout, advanced: options });
      void goto(`/cbt/runs/${encodeURIComponent(queued.id)}`);
    } catch (caught) { error = caught instanceof Error ? caught.message : 'Review the test settings.'; }
  }

  function retryRun(item: TelescopeJob) {
    const next = workspace.retryRun(item.id);
    if (next) void goto(`/cbt/runs/${encodeURIComponent(next.id)}`);
  }

  function enroll(event: SubmitEvent) {
    event.preventDefault(); error = ''; feedback = '';
    if (!agentName.trim()) { error = 'Enter an agent name.'; return; }
    const agent = workspace.enrollAgent(agentName.trim(), agentLocation.trim() || 'Not specified');
    enrolledName = agent.name;
    sampleCredential = `SAMPLE_NOT_VALID_${crypto.randomUUID()}`;
    agentName = ''; agentLocation = '';
    feedback = 'Sample enrollment created. This agent stays offline and cannot run tests.';
  }

  function requestAgentAction(agent: TelescopeAgent, action: 'drain' | 'activate' | 'revoke') {
    confirmAgent = { id: agent.id, action }; confirmRevoke = false; feedback = '';
  }

  function applyAgentAction() {
    if (!confirmAgent || (confirmAgent.action === 'revoke' && !confirmRevoke)) return;
    const action = confirmAgent.action;
    const label = confirmationAgent?.name ?? 'Agent';
    workspace.agentAction(confirmAgent.id, action);
    confirmAgent = null; confirmRevoke = false;
    feedback = `${label}: sample enrollment ${action === 'revoke' ? 'revoked' : action === 'drain' ? 'draining' : 'activated'}.`;
  }

  function chooseFile(file: File | undefined) {
    fileError = ''; previewResultId = ''; feedback = '';
    if (!file) { selectedFile = null; return; }
    if (!file.name.toLowerCase().endsWith('.zip')) { selectedFile = null; fileError = 'Choose a Cross Browser Test (CBT) result ZIP file.'; return; }
    if (file.size === 0) { selectedFile = null; fileError = 'Choose a ZIP file that is not empty.'; return; }
    selectedFile = file;
    if (!uploadName) uploadName = file.name.replace(/\.zip$/i, '');
  }

  function dropFile(event: DragEvent) {
    event.preventDefault(); dragActive = false;
    chooseFile(event.dataTransfer?.files[0]);
  }

  function previewUpload(event: SubmitEvent) {
    event.preventDefault(); error = '';
    if (!selectedFile) { fileError = 'Choose a ZIP file first.'; return; }
    const result = workspace.previewUpload(uploadName.trim() || selectedFile.name, uploadDescription.trim());
    previewResultId = result.id;
    feedback = 'Sample capture added to this preview. Your ZIP was not read, unpacked, or sent.';
  }

  function processDue() {
    const ids = dueDeliveries.map(delivery => delivery.id);
    for (const id of ids) workspace.deliveryAction(id, 'process');
    feedback = `${ids.length} sample ${ids.length === 1 ? 'delivery' : 'deliveries'} marked accepted. No request was sent.`;
  }
</script>

<div class="operations-stack">
  {#if view === 'run'}
    <div class="operations-intro"><p>Choose a browser agent and configure a page capture. The preview queues a local sample job; advance it yourself from the run details.</p></div>
    <Panel title="New test" subtitle="Run a single-page browser performance test">
      <form onsubmit={submitRun}>
        <div class="fields-grid">
          <div class="full-width"><TextField label="Page URL" bind:value={url} type="url" placeholder="https://example.com" required /></div>
          <SelectField label="Agent" value={agentId} options={agentChoices} onchange={selectAgent} required hint="Only active, online sample agents are available." placeholder="Choose an agent" />
          <SelectField label="Browser" bind:value={browser} options={browserChoices} required disabled={!browserChoices.length} hint="Browsers advertised by the selected agent." />
          <SelectField label="Device" bind:value={device} options={[{ value: 'Desktop', label: 'Desktop · 1440 × 900' }, { value: 'Mobile', label: 'Mobile · 390 × 844' }]} />
          <NumberField label="Timeout" bind:value={timeout} min={1} max={300} unit="seconds" required />
          <div class="full-width"><SelectField label="Trusted journey" value="page" options={[{value:'page',label:'Single-page navigation'}]} disabled hint="No scripted journeys are advertised by the sample agents." /></div>
          <div class="full-width"><TextField label="Test name" bind:value={name} placeholder="Storefront homepage" maxlength={200} /></div>
          <div class="full-width"><FormField id={`${uid}-description`} label="Description"><textarea id={`${uid}-description`} bind:value={description} rows="3" placeholder="What would you like to measure?"></textarea></FormField></div>
        </div>
        <div class="advanced-options"><CheckboxField label="Advanced options" bind:checked={showAdvanced} /></div>
        {#if showAdvanced}
          <FormField id={`${uid}-advanced`} label="Test options JSON" hint="Additional settings such as width, height, headers, cookies, or blocking. URL, browser, timeout, output, uploads, and scripts are managed separately.">
            <textarea id={`${uid}-advanced`} class="code-input" bind:value={advanced} rows="6" spellcheck="false"></textarea>
          </FormField>
        {/if}
        {#if !availableAgents.length}<p role="status" class="muted-copy">No active, online agent is available. Enrollments without a connection cannot execute a capture.</p>{/if}
        <FormActions submitLabel="Queue sample test" reset={false} disabled={!availableAgents.length || !browser} {error} />
      </form>
    </Panel>
    <Panel title="Recent runs" variant="table">
      <DataTable rows={workspace.jobs} columns={jobColumns} rowKey={row => row.id} rowLabel={row => row.name || row.url} rowHref={row => `/cbt/runs/${encodeURIComponent(row.id)}`} rowLinkLabel="Open run" expandable={false} label="Browser test runs" pageSize={8}>
        {#snippet rowActions(item)}
          {#if item.resultId && item.delivery === 'stored'}<a href={resultHref(item.resultId)}>View result</a>{/if}
          {#if ['queued', 'running'].includes(item.state)}<button type="button" onclick={() => workspace.cancelRun(item.id)}>Cancel</button>{/if}
          {#if ['failed', 'cancelled'].includes(item.state)}<button type="button" onclick={() => retryRun(item)}>Retry sample</button>{/if}
        {/snippet}
      </DataTable>
    </Panel>
  {:else if view === 'job'}
    {#if job}
      <Panel title={job.name || 'Browser test'}>
        {#snippet actions()}<StatusBadge label={job.state} tone={statusTone(job.state)} /><StatusBadge label={`Result ${job.delivery}`} tone={statusTone(job.delivery)} />{/snippet}
        <InlineDetails title="Run details" data={{ 'Page URL': job.url, Agent: jobAgent?.name ?? 'Unavailable agent', Browser: job.browser, Device: job.device, Timeout: `${job.timeout} seconds`, Created: dateTime(job.createdAt), Attempts: job.attempts, Description: job.description || 'No description' }} />
        {#if job.state === 'queued'}
          <p>This sample job is queued. Use the action below to preview the running state. No browser will be launched.</p>
          {#if !jobCanStart}<p class="muted-copy">The selected agent is offline, draining, revoked, or no longer advertises this browser. Queue a new run with an available agent.</p>{/if}
        {:else if job.state === 'running'}
          <p>The sample capture is in progress. Finish the preview to add an illustrative result to this workspace.</p>
        {:else if job.state === 'completed'}
          <p>The sample result is stored in this browser session and ready to inspect.</p>
        {:else if job.state === 'cancelled'}
          <p>This sample run was cancelled before a result was stored.</p>
        {:else}<p>The sample run failed. Retry creates a new queued run with the same settings.</p>{/if}
        <ButtonGroup label="Run actions" align="start">
          {#if job.state === 'queued'}<button type="button" data-tone="primary" disabled={!jobCanStart} onclick={() => workspace.advanceRun(job.id)}>Start sample capture</button>{/if}
          {#if job.state === 'running'}<button type="button" data-tone="primary" onclick={() => workspace.advanceRun(job.id)}>Finish sample capture</button>{/if}
          {#if ['queued', 'running'].includes(job.state)}<button type="button" onclick={() => workspace.cancelRun(job.id)}>Cancel run</button>{/if}
          {#if ['failed', 'cancelled'].includes(job.state)}<button type="button" data-tone="primary" onclick={() => retryRun(job)}>Retry sample run</button>{/if}
          {#if job.resultId && job.delivery === 'stored'}<a href={resultHref(job.resultId)} data-tone="primary">View stored result</a>{/if}
          <a href="/cbt/run">All runs</a>
        </ButtonGroup>
      </Panel>
      {#if Object.keys(job.advanced).length}<Panel title="Advanced configuration"><pre>{JSON.stringify(job.advanced, null, 2)}</pre></Panel>{/if}
    {:else}
      <Panel title="Run unavailable"><p>This run is not in the current sample session. Reloading resets sample runs.</p><ButtonGroup align="start" label="Run navigation"><a href="/cbt/run">View recent runs</a></ButtonGroup></Panel>
    {/if}
  {:else if view === 'agents'}
    <div class="operations-intro"><p>Manage browser runners and inspect their capabilities. Active agents accept work, draining agents finish existing work, and revoked agents cannot reconnect.</p></div>
    <Panel title="Enroll an agent">
      <form onsubmit={enroll}>
        <div class="fields-grid"><TextField label="Agent name" bind:value={agentName} placeholder="Amsterdam desktop" required maxlength={200} /><TextField label="Location" bind:value={agentLocation} placeholder="Amsterdam, NL" maxlength={200} /></div>
        <FormActions submitLabel="Create sample enrollment" reset={false} {error} />
      </form>
    </Panel>
    {#if sampleCredential}
      <Panel title={`Enrollment for ${enrolledName}`}>
        <p>This one-time sample credential is displayed only until you dismiss it. It is deliberately invalid and cannot connect an agent.</p>
        <TextField label="Sample enrollment credential" value={sampleCredential} readonly copyable hint="SAMPLE ONLY · not valid for authentication. It is not saved in browser storage." />
        <p class="muted-copy">The new enrollment remains offline with no advertised browsers. A real connected agent and controller are required to execute tests.</p>
        <ButtonGroup label="Credential actions" align="start"><button type="button" onclick={() => { sampleCredential = ''; enrolledName = ''; }}>Dismiss credential</button></ButtonGroup>
      </Panel>
    {/if}
    {#if confirmAgent && confirmationAgent}
      <Panel title={`Confirm ${confirmAgent.action} for ${confirmationAgent.name}`}>
        <p>{confirmAgent.action === 'revoke' ? 'Revocation removes the agent’s permission to reconnect. This preview updates only its sample enrollment.' : confirmAgent.action === 'drain' ? 'Draining stops new assignments while existing work may finish.' : 'Activation permits new assignments once the agent is online and advertises a supported browser.'}</p>
        {#if confirmAgent.action === 'revoke'}<CheckboxField label="Revoke this sample enrollment" bind:checked={confirmRevoke} />{/if}
        <ButtonGroup label="Confirm agent action" align="start"><button type="button" data-tone={confirmAgent.action === 'revoke' ? 'danger' : 'primary'} disabled={confirmAgent.action === 'revoke' && !confirmRevoke} onclick={applyAgentAction}>Confirm {confirmAgent.action}</button><button type="button" onclick={() => confirmAgent = null}>Cancel</button></ButtonGroup>
      </Panel>
    {/if}
    <Panel title="Browser agents" variant="table">
      <DataTable rows={workspace.agents} columns={agentColumns} rowKey={row => row.id} rowLabel={row => row.name} label="Browser agents" pageSize={8}>
        {#snippet rowActions(agent)}
          {#if agent.state === 'active'}<button type="button" onclick={() => requestAgentAction(agent, 'drain')}>Drain</button>{/if}
          {#if agent.state === 'draining'}<button type="button" onclick={() => requestAgentAction(agent, 'activate')}>Activate</button>{/if}
          {#if agent.state !== 'revoked'}<button type="button" data-tone="danger" onclick={() => requestAgentAction(agent, 'revoke')}>Revoke</button>{/if}
        {/snippet}
        {#snippet detail(agent)}<InlineDetails title="Agent details" data={{ ID: agent.id, Enrollment: agent.state, Connection: agent.online ? 'Online sample fixture' : 'Offline', 'Last seen': agent.platform === 'Awaiting connection' ? 'Never connected' : dateTime(agent.lastSeen), Browsers: agent.browsers, Platform: agent.platform }} />{/snippet}
      </DataTable>
    </Panel>
  {:else if view === 'upload'}
    <div class="operations-intro"><p>Bring a Cross Browser Test (CBT) CLI result archive into the results library.</p></div>
    <Panel title="Upload a result">
      <form onsubmit={previewUpload}>
        <FormField id={`${uid}-zip`} label="Cross Browser Test (CBT) result ZIP" required error={fileError} hint="This design preview checks the filename only. It does not read, unpack, or send your file; the next step adds a sample capture.">
          <div class="upload-drop" class:drag-active={dragActive} role="region" aria-label="Drop a Cross Browser Test (CBT) ZIP file" ondragover={event => { event.preventDefault(); dragActive = true; }} ondragleave={() => dragActive = false} ondrop={dropFile}>
            <Icon name="upload" size={28} /><strong>Choose a ZIP file or drop it here</strong>
            <input id={`${uid}-zip`} type="file" accept=".zip,application/zip,application/x-zip-compressed" bind:this={fileInput} onchange={event => chooseFile(event.currentTarget.files?.[0])} aria-describedby={`${uid}-zip-hint`} aria-invalid={!!fileError || undefined} />
            {#if selectedFile}<span>{selectedFile.name} · {(selectedFile.size / 1024).toFixed(1)} KiB selected</span>{/if}
          </div>
        </FormField>
        <div class="upload-metadata"><TextField label="Result name" bind:value={uploadName} placeholder="Storefront homepage" maxlength={200} /><FormField id={`${uid}-upload-description`} label="Description"><textarea id={`${uid}-upload-description`} bind:value={uploadDescription} rows="3" placeholder="Add context for this capture"></textarea></FormField></div>
        <FormActions submitLabel="Preview with sample capture" reset={false} disabled={!selectedFile} {error} />
        {#if selectedFile}<ButtonGroup label="File selection" align="start"><button type="button" onclick={() => { selectedFile = null; fileError = ''; if (fileInput) fileInput.value = ''; }}>Clear selected file</button></ButtonGroup>{/if}
      </form>
    </Panel>
    {#if previewResultId}<Panel title="Sample capture ready"><p>{feedback}</p><ButtonGroup label="Sample capture actions" align="start"><a data-tone="primary" href={resultHref(previewResultId)}>Open sample result</a><a href="/cbt/forwarding">View sample forwarding</a></ButtonGroup></Panel>{/if}
  {:else if view === 'forwarding'}
    <div class="operations-intro"><p>Inspect delivery attempts and retry pending forwards. Accepted means the destination accepted a request; it does not confirm remote storage.</p></div>
    <Panel title="ZIP forwarding">
      {#snippet actions()}<StatusBadge label="Enabled in sample workspace" tone="good" dot={false}/>{/snippet}
      <InlineDetails title="Delivery configuration" data={{Destination:'Team archive',Source:'Original uploaded ZIP',Mode:'Illustrative design preview',Storage:'Local results remain available independently'}}/>
      <p>Sample uploads add a pending delivery. Process the queue below to inspect acceptance and attempt history.</p>
    </Panel>
    <Panel title="Forwarding deliveries" variant="table">
      {#snippet actions()}<ButtonGroup label="Forwarding queue actions" compact><button type="button" disabled={!dueDeliveries.length} onclick={processDue}>Process {dueDeliveries.length || ''} pending sample {dueDeliveries.length === 1 ? 'delivery' : 'deliveries'}</button></ButtonGroup>{/snippet}
      <DataTable rows={workspace.deliveries} columns={deliveryColumns} rowKey={row => row.id} rowLabel={row => `${row.destination}: ${row.resultId}`} label="Result forwarding deliveries" pageSize={8}>
        {#snippet rowActions(delivery)}
          <a href={resultHref(delivery.resultId)}>View result</a>
          {#if delivery.state === 'pending'}<button type="button" onclick={() => workspace.deliveryAction(delivery.id, 'process')}>Process sample</button><button type="button" onclick={() => workspace.deliveryAction(delivery.id, 'pause')}>Pause</button>{/if}
          {#if delivery.state === 'paused'}<button type="button" onclick={() => workspace.deliveryAction(delivery.id, 'resume')}>Resume</button>{/if}
          {#if delivery.state === 'failed'}<button type="button" onclick={() => workspace.deliveryAction(delivery.id, 'retry')}>Retry</button>{/if}
          {#if ['pending', 'paused', 'failed'].includes(delivery.state)}<button type="button" onclick={() => workspace.deliveryAction(delivery.id, 'cancel')}>Cancel</button>{/if}
        {/snippet}
        {#snippet detail(delivery)}
          <div class="delivery-details"><StatusBadge label={delivery.state} tone={statusTone(delivery.state)} /><InlineDetails title="Delivery details" data={{ Destination: delivery.destination, Attempts: delivery.attempts, 'Last error': delivery.error || 'None', 'Remote storage': 'Not confirmed', 'Updated at': dateTime(delivery.updatedAt) }} />
            <h4>Attempt history</h4>
            {#if delivery.history.length}<ol class="delivery-history">{#each delivery.history as attempt}<li><time datetime={attempt.at}>{dateTime(attempt.at)}</time><span>{attempt.outcome}</span></li>{/each}</ol>{:else}<p class="muted-copy">No delivery attempts yet.</p>{/if}
          </div>
        {/snippet}
      </DataTable>
    </Panel>
  {/if}
  {#if feedback && !(view === 'upload' && previewResultId)}<p role="status" class="operation-feedback">{feedback}</p>{/if}
</div>

<style>
  .operations-stack, .upload-metadata, .delivery-details { display: grid; gap: var(--layout-gap); min-width: 0; }
  .operations-intro p { margin: 0; color: var(--muted); max-width: 80ch; line-height: var(--line-height-lead); }
  .fields-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); }
  .full-width { grid-column: 1 / -1; }
  .advanced-options, .upload-metadata { margin-top: var(--space-5); }
  .code-input, pre { font-family: var(--font-mono); font-size: var(--font-size-ui); }
  pre { margin: 0; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
  .muted-copy { color: var(--muted); }
  .operation-feedback { margin: 0; padding: var(--space-3) 0; color: var(--ink); }
  .upload-drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-3); min-height: 200px; padding: var(--space-6); border: 2px dashed var(--line-strong); border-radius: var(--radius-lg); background: var(--surface-sunken); color: var(--muted); text-align: center; }
  .upload-drop strong { color: var(--ink); font-size: var(--font-size-control); }
  .drag-active { border-color: var(--link); background: var(--selected); }
  .upload-drop input { max-width: 100%; font: inherit; }
  .upload-drop input::file-selector-button { padding: var(--space-2) var(--space-3); border: 1px solid var(--line-strong); border-radius: var(--control-radius); background: var(--surface); color: var(--ink); font: inherit; margin-right: var(--space-3); cursor: pointer; }
  .delivery-history { display: grid; gap: var(--space-3); margin: 0; padding-left: var(--space-5); }
  .delivery-history li { padding-left: var(--space-1); }
  .delivery-history time { display: block; color: var(--muted); font-size: var(--font-size-nested); margin-bottom: var(--space-1); }
  h4 { margin: 0; font-size: var(--font-size-control); }
  @media (max-width: 700px) { .fields-grid { grid-template-columns: minmax(0, 1fr); } .upload-drop { padding: var(--space-4); } }
</style>
