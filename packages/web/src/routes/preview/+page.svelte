<script lang="ts">
  import { page } from '$app/state';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import TelescopeShell from '../../../(app)/telescope/TelescopeShell.svelte';

  const loggedIn = $derived(Boolean(page.data.session));
  const pages = $derived([
    { label: 'Home', href: '/cbt', description: 'Workspace overview and recent results.' },
    { label: 'Run a test', href: page.data.runTestHref, description: 'Select a location and configure an illustrative browser test.' },
    { label: 'Remote agents', href: '/cbt/agents', description: 'Inspect capabilities and manage sample enrollments.' },
    ...(loggedIn ? [{ label: 'Test results', href: '/cbt/results', description: 'Browse saved sample captures in a list or grid.' }] : []),
    { label: 'Test run result', href: '/preview/cbt/result', description: 'Inspect one completed Chrome run, including metrics, waterfall, and capture details.' },
    { label: 'Upload results', href: '/cbt/upload', description: 'Preview the ZIP upload form without sending a file.' },
    { label: 'ZIP forwarding', href: '/cbt/forwarding', description: 'Inspect sample delivery states and attempt history.' },
    { label: 'Queued test run', href: '/cbt/runs/sample-run-queued', description: 'Advance a sample job through execution and delivery.' },
  ]);
</script>

<svelte:head>
  <title>Telescope page directory — Corridora</title>
  <meta name="description" content="Telescope pages built with the Corridora design system."/>
</svelte:head>

<TelescopeShell>
<div class="directory">
  <header>
    <StatusBadge label="Design preview" tone="info" dot={false}/>
    <h1>Telescope page directory</h1>
    <p>Explore the Telescope interface with Corridora components and illustrative local data.</p>
  </header>

  <ButtonGroup label="Directory navigation" align="start">
    <a href="/cbt" data-tone="signal">Open Telescope</a>
    {#if !loggedIn}<a href={page.data.loginHref}>Log In</a>{/if}
  </ButtonGroup>

  <Panel title="Workspace pages">
    <ul>
      {#each pages as item}
        <li><div><a href={item.href}>{item.label}</a><p>{item.description}</p></div><code>{item.href}</code></li>
      {/each}
    </ul>
  </Panel>

  {#if loggedIn}
  <Panel title="Example resource states">
    <ButtonGroup label="Resource state previews" align="start" compact>
      <a href="/cbt/results?_state=empty">Empty results</a>
      <a href="/cbt/results?_state=error">Unavailable results</a>
      <a href="/cbt/results">Populated results</a>
    </ButtonGroup>
  </Panel>
  {/if}

  <p>All runs, agents, uploads, and delivery actions are local examples. This interface does not launch real browser tests, read ZIP contents, or send uploads.</p>
</div>
</TelescopeShell>

<style>
  .directory {display:grid;gap:var(--space-6);max-width:1100px;margin:0 auto;padding:var(--space-6);}
  header {display:grid;justify-items:start;gap:var(--space-3);padding:var(--space-6);border:1px solid color-mix(in srgb,var(--dashboard-accent) 40%,var(--line));border-left:3px solid var(--dashboard-accent);border-radius:var(--radius-lg);background:linear-gradient(115deg,color-mix(in srgb,var(--info) 6%,transparent),color-mix(in srgb,var(--dashboard-accent) 12%,transparent)),var(--surface);}
  h1 {margin:0;font-family:var(--font-display);font-size:var(--font-size-page-title);font-weight:var(--display-weight);line-height:var(--line-height-title);}
  p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  ul {list-style:none;margin:0;padding:0;}
  li {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:var(--space-3);padding:var(--space-3) 0;border-bottom:1px solid var(--line);}
  li:last-child {border-bottom:0;}
  li a {font-size:var(--font-size-control);}
  code {color:var(--muted);font-family:var(--font-mono);font-size:var(--font-size-nested);overflow-wrap:anywhere;}
  @media(max-width:600px) {.directory,header {padding:var(--space-4);}}
</style>
