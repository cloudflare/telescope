<script lang="ts">
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import { vitalThresholds } from '@corridora/design-system/distribution-comparison.ts';
  import { formatTelescopeMetric } from './telescope-summary.ts';
  import type { TelescopeVitalName } from './telescope-vitals.ts';

  let { metric, value, rated = true, comparable = true }: {
    metric: TelescopeVitalName;
    value?: number | null;
    rated?: boolean;
    comparable?: boolean;
  } = $props();
  const thresholds = $derived(vitalThresholds[metric]!);
  const label = $derived(formatTelescopeMetric(value, metric === 'cls' ? 'score' : 'ms'));
  const tone = $derived(value == null || !Number.isFinite(value) || value < 0 || !comparable ? 'neutral'
    : value <= thresholds.good ? 'good' : value <= thresholds.poor ? 'warning' : 'critical');
</script>

{#if rated}<StatusBadge {label} {tone}/>{:else}{label}{/if}
