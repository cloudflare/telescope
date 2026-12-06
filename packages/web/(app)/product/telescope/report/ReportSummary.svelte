<script lang="ts">
  import MetricCardGroup from '@corridora/design-system/components/MetricCardGroup.svelte';
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import type { Metric, Tone } from '@corridora/design-system/types.ts';
  import { formatTelescopeMetric, telescopeSummaryProvenanceLabel, type TelescopeCaptureSummary, type TelescopeMetricUnit } from '../../../../src/lib/host/telescope-summary.ts';

  let { summary, coreOnly = false }: { summary: TelescopeCaptureSummary; coreOnly?: boolean } = $props();
  const { metrics, definitions } = $derived(summary);

  function tile(label: string, value: number | null, unit: TelescopeMetricUnit = 'ms', description?: string, thresholds?: [number, number]): Metric {
    const tone: Tone = value === null || !thresholds ? 'neutral' : value <= thresholds[0] ? 'good' : value <= thresholds[1] ? 'warning' : 'critical';
    return { label, value: formatTelescopeMetric(value, unit), tone, description,
      statusLabel: tone === 'good' ? 'Good' : tone === 'warning' ? 'Needs improvement' : tone === 'critical' ? 'Poor' : undefined };
  }

  const core = $derived([
    tile('LCP', metrics.lcp, 'ms', 'Final Largest Contentful Paint candidate.', [2500, 4000]),
    tile('CLS', metrics.cls, 'score', definitions.cls === 'session-window' ? 'Largest layout shift session window.' : 'Layout shift calculation is unspecified.',
      definitions.cls === 'session-window' ? [0.1, 0.25] : undefined),
    ...(metrics.inp === null ? [] : [tile('INP', metrics.inp, 'ms', 'Interaction to Next Paint measured during the capture.', [200, 500])]),
  ]);
  const performance = $derived([
    tile('FCP', metrics.fcp, 'ms', 'First Contentful Paint.', [1800, 3000]),
    tile('TTFB', metrics.ttfb, 'ms', definitions.ttfb === 'navigation-to-response-start' ? 'Time from navigation start to first response bytes.' : 'First-byte timing origin is unspecified.',
      definitions.ttfb === 'navigation-to-response-start' ? [800, 1800] : undefined),
    tile('Page Load Time', metrics.load, 'ms', definitions.load === 'navigation-to-load-end' ? 'Time from navigation start to the end of the load event.' : 'Page-load timing boundaries are unspecified.'),
    tile('DOM Content Loaded', metrics.domContentLoaded),
    ...[
      ['Total Blocking Time', metrics.tbt],
      ['Speed Index', metrics.speedIndex],
    ].flatMap(([label, value]) => typeof label === 'string' && typeof value === 'number' ? [tile(label, value)] : []),
  ]);
  const network = $derived([
    tile('Requests', metrics.requestCount, 'count'),
    tile('Network Failures', metrics.networkFailureCount, 'count', 'Requests with no HTTP response.'),
    tile('HTTP 4xx', metrics.http4xxCount, 'count'),
    tile('HTTP 5xx', metrics.http5xxCount, 'count'),
    tile('Document Status', metrics.documentStatus, 'count'),
    tile('Document Transfer', metrics.documentTransferBytes, 'bytes'),
    tile(summary.definitions.transferBytes === 'wpt-reported-transfer' ? 'WPT Transfer' : 'Observed Transfer', metrics.transferBytes, 'bytes', summary.definitions.transferBytes === 'wpt-reported-transfer' ? 'bytesIn as reported by WebPageTest; the measurement boundary follows the source result.' : 'Total transferred bytes reported by the HAR entries with a known transfer size.'),
    tile('Requests With Transfer Size', metrics.transferSizeCount, 'count'),
  ]);
  const status = $derived([
    summary.provenance === 'native' ? '' : telescopeSummaryProvenanceLabel(summary.provenance),
    summary.availability === 'partial' ? 'Partial measurements' : summary.availability === 'unavailable' ? 'Measurements unavailable' : '',
  ].filter(Boolean).join(' · '));
</script>

{#if coreOnly}
  {@render coreVitals()}
{:else}
  {#if status}<p class="summary-status">{status}</p>{/if}
  {#if summary.scope === 'interaction'}
    <Panel title="Action Metrics">
      <MetricCardGroup metrics={[tile('Action Duration', metrics.actionDuration)]} label="Action interval" showChart={false}/>
    </Panel>
  {:else}
    <div class="summary-groups">
      {@render coreVitals()}
      <Panel title="Performance Metrics"><MetricCardGroup metrics={performance} label="Performance diagnostics" showChart={false}/></Panel>
    </div>
  {/if}
  {#if network.some(metric => metric.value !== 'Unavailable')}
    <Panel title="Network Summary"><MetricCardGroup metrics={network} label="Network measurements" showChart={false}/></Panel>
  {/if}
{/if}

{#snippet coreVitals()}
  <Panel title="Core Web Vitals"><MetricCardGroup metrics={core} label="Core Web Vitals" showChart={false}/></Panel>
{/snippet}

<style>
  .summary-status {margin:0;color:var(--muted);font-size:var(--font-size-ui);}
  .summary-groups {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);gap:var(--space-4);}
  @media(max-width:900px){.summary-groups{grid-template-columns:minmax(0,1fr);}}
</style>
