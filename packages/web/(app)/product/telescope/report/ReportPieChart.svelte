<script lang="ts">
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import { resourceColor } from './resource-data.ts';
  import type { ChartDatum } from './resource-data.ts';

  let { title, data, description = '', format = (value: number) => String(value) }: {
    title: string;
    data: ChartDatum[];
    description?: string;
    format?: (value: number) => string;
  } = $props();
  const uid = $props.id();
  let selected = $state<string | null>(null);
  let hovered = $state<string | null>(null);
  const values = $derived(data.filter(item => Number.isFinite(item.value) && item.value > 0));
  const total = $derived(values.reduce((sum, item) => sum + item.value, 0));
  const active = $derived(values.find(item => item.label === (hovered ?? selected)));
  const slices = $derived.by(() => {
    let angle = -Math.PI / 2;
    return values.map((item, index) => {
      const end = angle + item.value / total * Math.PI * 2;
      const path = `M 120 120 L ${120 + 100 * Math.cos(angle)} ${120 + 100 * Math.sin(angle)} A 100 100 0 ${end - angle > Math.PI ? 1 : 0} 1 ${120 + 100 * Math.cos(end)} ${120 + 100 * Math.sin(end)} Z`;
      angle = end;
      return { ...item, path, color: resourceColor(item.label, index) };
    });
  });
  function toggle(label: string): void { selected = selected === label ? null : label; }
  function key(event: KeyboardEvent, label: string): void {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(label); }
    if (event.key === 'Escape') { selected = null; hovered = null; }
  }
</script>

<figure class="distribution">
  {#if !values.length}
    <p class="no-chart" role="status">No data available for {title.toLowerCase()}.</p>
  {:else}
    <svg viewBox="0 0 240 240" aria-labelledby={`${uid}-title`} role="group">
      <title id={`${uid}-title`}>{title}. {description}</title>
      {#each slices as slice}
        {#if slices.length === 1}
          <circle cx="120" cy="120" r="100" fill={slice.color} role="button" tabindex="0" aria-pressed={selected === slice.label}
            aria-label={`${slice.label}: ${format(slice.value)}, ${slice.percentage}`} onclick={() => toggle(slice.label)} onkeydown={event => key(event, slice.label)}
            onmouseenter={() => hovered = slice.label} onmouseleave={() => hovered = null} onfocus={() => hovered = slice.label} onblur={() => hovered = null}/>
        {:else}
          <path d={slice.path} fill={slice.color} class:subdued={!!(hovered ?? selected) && (hovered ?? selected) !== slice.label}
            role="button" tabindex="0" aria-pressed={selected === slice.label} aria-label={`${slice.label}: ${format(slice.value)}, ${slice.percentage}`}
            onclick={() => toggle(slice.label)} onkeydown={event => key(event, slice.label)}
            onmouseenter={() => hovered = slice.label} onmouseleave={() => hovered = null} onfocus={() => hovered = slice.label} onblur={() => hovered = null}/>
        {/if}
      {/each}
      <circle class="chart-hole" cx="120" cy="120" r="57"/>
      <text x="120" y="116" text-anchor="middle" class="chart-value">{format(active?.value ?? total)}</text>
      <text x="120" y="139" text-anchor="middle" class="chart-label">{active?.label ?? 'Total'}</text>
    </svg>
    <figcaption>
      {#if description}<p>{description}</p>{/if}
      <ButtonGroup label={`${title} legend`} align="start" compact>
        {#each slices as slice}<button type="button" aria-pressed={selected === slice.label} data-tone={selected === slice.label ? 'primary' : undefined}
          onclick={() => toggle(slice.label)} onmouseenter={() => hovered = slice.label} onmouseleave={() => hovered = null}
          onfocus={() => hovered = slice.label} onblur={() => hovered = null}>
          <span class="legend-swatch" style:background={slice.color}></span>{slice.label}: {format(slice.value)} ({slice.percentage})
        </button>{/each}
      </ButtonGroup>
    </figcaption>
  {/if}
</figure>

<style>
  .distribution {display:grid;justify-items:center;gap:var(--space-4);margin:0;min-width:0;}
  svg {display:block;width:min(100%,280px);overflow:visible;}
  svg [role="button"] {cursor:pointer;transition:opacity var(--duration-fast);stroke:var(--surface);stroke-width:1;}
  svg [role="button"]:focus-visible {outline:2px solid var(--focus);outline-offset:3px;}
  .subdued {opacity:0.35;}
  .chart-hole {fill:var(--surface);pointer-events:none;}
  .chart-value,.chart-label {fill:var(--ink);pointer-events:none;font-family:var(--font-sans);}
  .chart-value {font-size:var(--font-size-title);font-weight:600;}
  .chart-label {font-size:var(--font-size-ui);}
  figcaption {display:grid;gap:var(--space-3);width:100%;}
  p {margin:0;text-align:center;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .legend-swatch {width:var(--space-3);height:var(--space-3);flex-shrink:0;border-radius:var(--radius-sm);}
  .no-chart {display:grid;place-content:center;min-height:240px;}
</style>
