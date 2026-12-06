<script lang="ts">
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import MetricCardGroup from '@corridora/design-system/components/MetricCardGroup.svelte';
  import type { Metric } from '@corridora/design-system/types.ts';
  import type { TelescopeInsights } from './telescope-insights.ts';
  let { insights }: { insights?: TelescopeInsights } = $props();
  const lighthouse = $derived(insights?.lighthouse);
  const carbon = $derived(insights?.carbon);
  const labels: Record<string, string> = { performance: 'Performance', accessibility: 'Accessibility', 'best-practices': 'Best practices', seo: 'SEO' };
  const scores = $derived(Object.entries(lighthouse?.scores ?? {}).map(([key, score]): Metric => ({
    label: labels[key] ?? key,
    value: score == null ? 'Unavailable' : String(Math.round(score * 100)),
    tone: score == null ? 'neutral' : score >= .9 ? 'good' : score >= .5 ? 'warning' : 'critical',
  })));
</script>
<Panel title="Lighthouse audit">
  {#if lighthouse?.status === 'completed'}
    <MetricCardGroup metrics={scores} label="Lighthouse scores" showChart={false}/>
    <p>Starting page · Chromium · Desktop · Simulated throttling · Lighthouse {lighthouse.version ?? 'version unavailable'}</p>
    <p>{lighthouse.failedAuditCount ?? 'Unknown number of'} audits need review. Accessibility results are automated checks; manual evaluation is still required.</p>
    {#if lighthouse.findings?.length}<ul>{#each lighthouse.findings as finding}<li>{finding.title}</li>{/each}</ul>{/if}
  {:else}<p>{lighthouse ? `Audit ${lighthouse.status}. The browser capture remains available.` : 'Lighthouse was not requested or no audit evidence is available.'}</p>{/if}
</Panel>
<Panel title="Carbon estimate">
  {#if carbon?.status === 'ready'}
    <p><strong>{carbon.gramsCO2e?.toPrecision(3)} g CO₂e</strong> for this captured page view.</p>
    <p>{carbon.transferBytes?.toLocaleString()} observed bytes · {carbon.knownRequests}/{carbon.totalRequests} requests with transfer sizes.</p>
  {:else}<p>An estimate requires a completed page view with transfer sizes for every request. It is unavailable for this selection.</p>{/if}
  {#if carbon}<p>Model SWD v4 · CO₂.js 0.19.0 · Global average electricity · Green hosting unverified. This models the captured transfers, including their observed cache behavior. It does not measure the test runner's electricity usage. <a href="https://github.com/thegreenwebfoundation/co2.js">CO₂.js by the Green Web Foundation</a>.</p>{/if}
</Panel>
