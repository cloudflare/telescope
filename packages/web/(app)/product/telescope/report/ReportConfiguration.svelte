<script lang="ts">
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import { downloadArchive } from '../archive.ts';
  import { downloadFile } from '../model.ts';
  import type { TelescopeResult } from '../model.ts';
  import type { ReportCapture } from './types.ts';
  import { capturedCommand, configurationRows, sanitizedConfiguration } from './configuration.ts';
  import ReportRuntime from './ReportRuntime.svelte';

  let { capture, result, isSystemAdmin = false }: { capture: ReportCapture; result: TelescopeResult; isSystemAdmin?: boolean } = $props();
  let copyMessage = $state('');
  let jsonCopyMessage = $state('');
  let archiveError = $state('');
  const configuration = $derived(capture.config);
  const rows = $derived(configuration ? configurationRows(configuration) : []);
  const safeConfiguration = $derived(configuration ? sanitizedConfiguration(configuration) : null);
  const json = $derived(safeConfiguration ? JSON.stringify(safeConfiguration, null, 2) : '');
  const command = $derived(capturedCommand(configuration));
  const stepSuffix = $derived(capture.step ? `-${capture.step.id}` : '');
  const hasFullSession = $derived(!!capture.scenario || !!capture.artifactBase);
  const canDownloadSample = $derived(capture.sample && !result.artifactSource && !!(capture.config || capture.har || capture.metrics || capture.resources.length || capture.console.length));
  const hasDownload = $derived(!!capture.downloads.zip || canDownloadSample || !!capture.downloads.har || !!capture.har || hasFullSession && (!!capture.downloads.fullHar || !!capture.rootHar));

  $effect(() => { capture.config; copyMessage = ''; jsonCopyMessage = ''; archiveError = ''; });

  async function downloadExample(): Promise<void> {
    archiveError = '';
    try { await downloadArchive(result, isSystemAdmin); }
    catch { archiveError = 'The example archive could not be generated. Try again in a browser with local cryptographic support.'; }
  }

  async function copy(value: string, kind: 'command' | 'json'): Promise<void> {
    let message: string;
    try {
      await navigator.clipboard.writeText(value);
      message = kind === 'command' ? 'Command copied with sensitive argument values redacted.' : 'Configuration JSON copied.';
    } catch {
      message = 'Clipboard access is unavailable. Select the text below and copy it.';
    }
    if (kind === 'command') copyMessage = message; else jsonCopyMessage = message;
  }
</script>

<div class="configuration-flow">
  <ReportRuntime {result} {isSystemAdmin}/>
  {#if isSystemAdmin}
  <Panel title="Download">
    <p class="configuration-copy">{capture.sample ? 'Download the illustrative capture artifacts.' : 'Download the saved result archive and network capture.'}</p>
    <ButtonGroup label="Result artifact downloads" align="start">
      {#if capture.downloads.zip}
        <a href={capture.downloads.zip} download={`${result.id}.zip`}>Download ZIP</a>
      {:else if canDownloadSample}
        <button type="button" onclick={downloadExample}>Download example ZIP</button>
      {/if}
      {#if capture.downloads.har}
        <a href={capture.downloads.har} download={`${result.id}${stepSuffix}.har`}>{capture.step ? 'Download step HAR' : 'Download HAR'}</a>
      {:else if capture.har}
        <button type="button" onclick={() => downloadFile(`${result.id}${stepSuffix}.har`, JSON.stringify(capture.har, null, 2))}>{capture.step ? 'Download step HAR' : 'Download HAR'}</button>
      {/if}
      {#if hasFullSession && capture.downloads.fullHar}
        <a href={capture.downloads.fullHar} download={`${result.id}-session.har`}>Download full session HAR</a>
      {:else if hasFullSession && capture.rootHar}
        <button type="button" onclick={() => downloadFile(`${result.id}-session.har`, JSON.stringify(capture.rootHar, null, 2))}>Download full session HAR</button>
      {/if}
      {#if safeConfiguration}
        <button type="button" onclick={() => downloadFile(`${result.id}-config.json`, json)}>Download sanitized configuration</button>
      {/if}
    </ButtonGroup>
    {#if archiveError}<p role="alert" class="configuration-copy">{archiveError}</p>{/if}
    {#if !hasDownload}<p class="configuration-copy">No downloadable archive or HAR is available for this result.</p>{/if}
  </Panel>

    <Panel title="CLI command">
      {#if command}
      <p class="configuration-copy">The command recorded with this test. Sensitive argument values are redacted; replace those placeholders before running it.</p>
      <pre class="configuration-code" tabindex="0" aria-label="Captured Cross Browser Test (CBT) command"><code>{command}</code></pre>
      <ButtonGroup label="Command line actions" align="start" compact><button type="button" onclick={() => copy(command!, 'command')}>Copy command</button></ButtonGroup>
      {#if copyMessage}<p role="status" class="copy-feedback">{copyMessage}</p>{/if}
      {:else}<p class="configuration-copy">No CLI command was captured for this test.</p>{/if}
    </Panel>

  <Panel title="Configuration">
    {#if configuration}
      <dl class="configuration-values">
        {#each rows as row (row.label)}
          <div><dt>{row.label}</dt><dd class:unavailable={row.value === 'N/A'}>{row.value}</dd></div>
        {/each}
      </dl>
      <details class="configuration-details">
        <summary>Full configuration JSON</summary>
        <p class="configuration-copy">Credentials, cookies, request headers, upload URLs, and browser argument values are omitted from this view.</p>
        <ButtonGroup label="Configuration JSON actions" align="start" compact><button type="button" onclick={() => copy(json, 'json')}>Copy JSON</button></ButtonGroup>
        {#if jsonCopyMessage}<p role="status" class="copy-feedback">{jsonCopyMessage}</p>{/if}
        <pre class="configuration-code" tabindex="0" aria-label="Sanitized captured configuration"><code>{json}</code></pre>
      </details>
    {:else}
      <p class="configuration-copy">Configuration data is unavailable for this test. Available capture downloads are listed above.</p>
    {/if}
    <div class="configuration-runtime"><ReportRuntime {result} {isSystemAdmin} section="details"/></div>
  </Panel>
  {/if}
</div>

<style>
  .configuration-flow {display:grid;gap:var(--space-4);min-width:0;}
  .configuration-runtime {margin-top:var(--space-6);}
  .configuration-copy {margin:0 0 var(--space-4);color:var(--muted);font-size:var(--font-size-control);line-height:var(--line-height-lead);}
  .configuration-values {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:var(--space-5);margin:0;}
  .configuration-values > div {min-width:0;}
  dt {margin-bottom:var(--space-1);color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-ui);}
  dd {margin:0;color:var(--ink);font-size:var(--font-size-control);line-height:var(--line-height-control);overflow-wrap:anywhere;white-space:pre-wrap;}
  dd.unavailable {color:var(--muted);}
  .configuration-details {margin-top:var(--space-6);padding-top:var(--space-4);border-top:1px solid var(--line);}
  summary {cursor:pointer;font-size:var(--font-size-control);font-weight:var(--font-weight-label);color:var(--ink);margin-bottom:var(--space-4);}
  .configuration-code {margin:var(--space-4) 0;padding:var(--space-4);max-height:36rem;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--line);border-radius:var(--radius);background:var(--code-bg);color:var(--ink);font-family:var(--font-mono);font-size:var(--font-size-ui);line-height:var(--line-height-ui);}
  .configuration-code:focus-visible,summary:focus-visible {outline:var(--control-focus-outline);outline-offset:var(--control-focus-offset);}
  .copy-feedback {margin:var(--space-3) 0 0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-ui);}
</style>
