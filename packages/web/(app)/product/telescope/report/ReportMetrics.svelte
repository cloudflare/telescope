<script lang="ts">
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import TelescopeCustomMetrics from '../../../../src/lib/host/TelescopeCustomMetrics.svelte';
  import MetricCardGroup from '@corridora/design-system/components/MetricCardGroup.svelte';
  import DataTable from '@corridora/design-system/components/DataTable.svelte';
  import InlineDetails from '@corridora/design-system/components/InlineDetails.svelte';
  import { formatTelescopeMetric } from '../../../../src/lib/host/telescope-summary.ts';
  import type { TelescopeCaptureSummary } from '../../../../src/lib/host/telescope-summary.ts';
  import type { Metric, TableColumn, Tone } from '@corridora/design-system/types.ts';
  import ReportSummary from './ReportSummary.svelte';
  import type { ReportCapture } from './types.ts';
  import { finite, navigationDiagram, timing, transferSize, type TimestampRow, type TimingTick } from './metrics/navTiming.ts';

  let { capture, detailed = true, summary }: { capture: ReportCapture; detailed?: boolean; summary?: TelescopeCaptureSummary } = $props();
  let hoveredField = $state('');
  let selectedField = $state('');
  const metrics = $derived(capture.metrics);
  const nav = $derived(metrics?.navigationTiming);
  const diagram = $derived(nav ? navigationDiagram(nav) : null);
  const interaction = $derived(capture.step?.kind === 'interaction');
  const windowedCls = $derived(summary?.definitions.cls === 'session-window');
  const entries = $derived(capture.har?.log.entries ?? []);
  const transferred = $derived(capture.har ? entries.reduce((sum, entry) => {
    const size = entry.response?._transferSize ?? entry.response?.content?.size;
    return sum + (finite(size) ? Math.max(0, size) : 0);
  }, 0) : undefined);
  const paint = $derived((metrics?.paintTiming ?? []).map((entry, index) => ({ ...entry, id: String(index + 1) })));
  const lcpEntries = $derived((metrics?.largestContentfulPaint ?? []).map((entry, index) => ({ ...entry, rowId: String(index + 1), candidate: index + 1 })));
  const lastLcp = $derived(lcpEntries[lcpEntries.length - 1]);
  const lcp = $derived(lastLcp ? finite(lastLcp.renderTime) && lastLcp.renderTime > 0 ? lastLcp.renderTime : lastLcp.startTime : undefined);
  const shifts = $derived((metrics?.layoutShifts ?? []).map((entry, index) => ({ ...entry, id: String(index + 1), included: !entry.hadRecentInput })));
  const cls = $derived(metrics?.layoutShifts ? shifts.filter(entry => entry.included).reduce((sum, entry) => sum + (finite(entry.value) ? entry.value : 0), 0) : undefined);
  const server = $derived((nav?.serverTiming ?? []).map((entry, index) => ({ ...entry, id: String(index + 1) })));
  const measures = $derived((metrics?.userTiming ?? []).filter(entry => entry.entryType === 'measure').map((entry, index) => ({ ...entry, id: String(index + 1) })));
  const marks = $derived((metrics?.userTiming ?? []).filter(entry => entry.entryType === 'mark').map((entry, index) => ({ ...entry, id: String(index + 1) })));
  const highlightedField = $derived(hoveredField || selectedField);
  const coreMetrics = $derived<Metric[]>([
    { label: 'LCP', value: timing(lcp), description: 'The final settled Largest Contentful Paint candidate.', tone: rating(lcp, 2500, 4000), statusLabel: ratingLabel(lcp, 2500, 4000) },
    { label: 'CLS', value: cls === undefined ? 'Unavailable' : cls.toFixed(3), description: 'Sum of recorded layout shifts without recent input.', tone: rating(cls, 0.1, 0.25), statusLabel: ratingLabel(cls, 0.1, 0.25) },
  ]);
  const intervalMetrics = $derived<Metric[]>([
    { label: 'Action duration', value: timing(capture.step?.durationMs) },
    { label: 'Requests started', value: capture.har ? String(entries.length) : 'Unavailable' },
    { label: 'Transferred', value: transferSize(transferred) },
    { label: 'Layout shift events', value: metrics?.layoutShifts ? String(shifts.length) : 'Unavailable' },
  ]);
  const timestampColumns: TableColumn<TimestampRow>[] = [
    { key: 'field', label: 'Field', cell: timestampField },
    { key: 'msRel', label: 'ms from fetchStart', format: value => timing(value) },
    { key: 'note', label: 'Role' },
  ];
  const axis = [0, 0.25, 0.5, 0.75, 1];

  function rating(value: number | undefined, good: number, poor: number): Tone {
    return value === undefined ? 'neutral' : value <= good ? 'good' : value <= poor ? 'warning' : 'critical';
  }
  function ratingLabel(value: number | undefined, good: number, poor: number): string {
    return value === undefined ? 'No data' : value <= good ? 'Good' : value <= poor ? 'Needs improvement' : 'Poor';
  }
  function tickHighlighted(tick: TimingTick): boolean {
    return !!highlightedField && tick.sourceField === highlightedField;
  }
</script>

{#if detailed}<TelescopeCustomMetrics values={capture.customMetrics ?? []}/>{/if}

{#snippet timestampField(_value: unknown, row: TimestampRow)}
  <span onpointerenter={() => hoveredField = row.field} onpointerleave={() => hoveredField = ''}>{row.field}</span>
{/snippet}

<div class="metrics-flow">
  {#if !interaction && summary}<ReportSummary {summary} coreOnly/>{/if}
  {#if interaction}
    <Panel title="Interaction interval">
      <MetricCardGroup metrics={intervalMetrics} label="Measured interaction interval" showChart={false}/>
      <p class="scope-note">These diagnostics cover this action. Document navigation metrics and Core Web Vital ratings do not apply to this interval.</p>
    </Panel>
    {#if detailed}
      {@render userTiming()}
      {@render layoutShiftEvents()}
    {/if}
  {:else if capture.importedMetrics}
    <Panel title="WebPageTest measurements" subtitle={`Run ${capture.importedMetrics.run} · ${capture.importedMetrics.view} view · step ${capture.importedMetrics.step}`}>
      <DataTable rows={capture.importedMetrics.metrics} label="Imported WebPageTest measurements" rowKey={row => row.field} showFiltering={false} showPagination={false} expandable={false} columns={[
        {key:'name',label:'Measurement'}, {key:'field',label:'WPT field'}, {key:'value',label:'Value',format:(value,row)=>formatTelescopeMetric(value,row.unit)},
      ]}/>
      {#each capture.importedMetrics.warnings as warning}<p class="scope-note">{warning}</p>{/each}
    </Panel>
  {:else if !metrics}
    <Panel title="Metrics unavailable"><p>No metrics artifact was recorded for this capture.</p></Panel>
  {:else}
    {#if !summary}<Panel title="Core Web Vitals"><MetricCardGroup metrics={coreMetrics} label="Recorded Core Web Vitals" showChart={false}/></Panel>{/if}
    {#if detailed}
      <Panel title="Navigation Timing" subtitle="Each track uses its own time range relative to fetchStart. Inspect a timestamp to highlight its markers.">
        {#if diagram}
          <div class="navigation-scroll" tabindex="0" role="region" aria-label="Scrollable navigation timing diagram">
            <div class="navigation-diagram">
              {#each [
                {name:'First Request',ticks:diagram.frTicks,spans:diagram.frSpans,totalMs:diagram.frTotalMs},
                {name:'Page-scoped',ticks:diagram.pageTicks,spans:diagram.pageSpans,totalMs:diagram.totalMs},
              ] as track}
                <section class="timing-track" aria-label={track.name}>
                  <div class="timing-track-heading">
                    <h4>{track.name}</h4>
                    <span class="timing-range">{timing(0)} – {timing(track.totalMs)}</span>
                  </div>
                  <div class="tick-area">
                    {#each track.ticks as tick}
                      <div class="timing-tick" class:is-highlighted={tickHighlighted(tick)}
                        class:align-right={tick.align === 'right'} style:left={`${tick.leftPct}%`} style:top={`${tick.lane * 2}rem`} style:--tick-color={tick.color ?? 'var(--muted)'}>
                        <span class="tick-stem"></span><span class="tick-label"><strong>{tick.field}</strong><span>{timing(tick.msRel)}</span></span>
                      </div>
                      {#if ['TTFB','DCL','Page Load'].includes(tick.group ?? '')}
                        <div class="timing-bracket" class:is-highlighted={tickHighlighted(tick)} style:width={`${tick.leftPct}%`} style:--tick-color={tick.color ?? 'var(--muted)'}></div>
                      {/if}
                    {/each}
                  </div>
                  <div class="timing-bar">
                    {#each axis as fraction}<span class="axis-line" style:left={`${fraction * 100}%`}></span>{/each}
                    {#each track.spans as span}<span class="timing-span" style:left={`${span.leftPct}%`} style:width={`${span.widthPct}%`} style:background={span.color} title={`${span.label}: ${timing(span.ms)}`}></span>{/each}
                  </div>
                  <div class="timing-axis">{#each axis as fraction}<span>{timing(track.totalMs * fraction)}</span>{/each}</div>
                </section>
              {/each}
            </div>
          </div>
          <div class="timing-legend">
            <h4>Legend</h4>
            {#each [{name:'First Request',items:diagram.frLegend},{name:'Page-scoped',items:diagram.pageLegend}] as section}
              <h5>{section.name}</h5>
              <ul class="legend-items" aria-label={`${section.name} timing groups`}>
                {#each section.items as item}
                  <li>
                    <span class="legend-swatch" style:background={item.color} aria-hidden="true"></span>
                    <span>{item.label}{item.note ?? ''}</span>
                    <strong>{timing(item.ms)}</strong>
                    {#if item.secondary}<span class="legend-secondary">{item.secondary}</span>{/if}
                  </li>
                {/each}
              </ul>
            {/each}
            {#if diagram.hasFuzzyDom}<p class="scope-note">* DCL left edge is approximate: parsing begins somewhere between responseStart and responseEnd.</p>{/if}
          </div>
          <details class="metric-disclosure">
            <summary>All timestamps · {diagram.timestampRows.length} recorded fields</summary>
            <p class="scope-note">Times are relative to fetchStart ({timing(diagram.base)}). Hover a field or use its highlight action to locate it in the diagram.</p>
            <DataTable rows={diagram.timestampRows} columns={timestampColumns} label="Navigation timing timestamps" rowKey={row => row.field} expandable={false} showFiltering={false} showPagination={false} selectedRowKey={selectedField}>
              {#snippet rowActions(row)}<button type="button" aria-pressed={selectedField === row.field}
                onpointerenter={() => hoveredField = row.field} onpointerleave={() => hoveredField = ''}
                onfocus={() => hoveredField = row.field} onblur={() => hoveredField = ''}
                onclick={() => selectedField = selectedField === row.field ? '' : row.field}>Highlight timestamp</button>{/snippet}
            </DataTable>
          </details>
        {:else}<p>No navigation timing data was recorded for this capture.</p>{/if}
      </Panel>
      <Panel title="Server Timing">
        {#if server.length}<details class="metric-disclosure" open><summary>Entries · {server.length}</summary>
          <DataTable rows={server} label="Server Timing entries" rowKey={row => row.id} expandable={false} showFiltering={false} showPagination={false} columns={[
            {key:'name',label:'Name'}, {key:'description',label:'Description',format:value=>String(value ?? '—')}, {key:'duration',label:'Duration',format:value=>timing(value)},
          ]}/>
        </details>{:else}<p>No server timing data: the server did not send a Server-Timing header.</p>{/if}
      </Panel>
      {@render userTiming()}
      <Panel title="Paint Timing">
        <DataTable rows={paint} label="Recorded paint entries" rowKey={row => row.id} emptyLabel="No paint timing entries recorded." expandable={false} showFiltering={false} showPagination={false} columns={[
          {key:'name',label:'Paint'}, {key:'startTime',label:'Start',format:value=>timing(value)}, {key:'duration',label:'Duration',format:value=>timing(value)},
        ]}/>
      </Panel>
      <Panel title="Largest Contentful Paint candidates" subtitle="The final recorded candidate determines LCP; renderTime is preferred when it is available.">
        <DataTable rows={lcpEntries} label="LCP candidates" rowKey={row => row.rowId} emptyLabel="No Largest Contentful Paint candidates recorded." showFiltering={false} showPagination={false} columns={[
          {key:'candidate',label:'Candidate'}, {key:'startTime',label:'Start',format:value=>timing(value)}, {key:'renderTime',label:'Render time',format:value=>timing(value)},
          {key:'loadTime',label:'Load time',format:value=>timing(value)}, {key:'size',label:'Size (px²)'}, {key:'url',label:'Resource URL'},
        ]}>
          {#snippet detail(row)}<InlineDetails title="LCP element" data={row.element ? {candidateId:row.id ?? 'Not recorded',...row.element} : {message:'Element attribution was not recorded.'}}/>{/snippet}
        </DataTable>
      </Panel>
      {@render layoutShiftEvents()}
    {/if}
  {/if}
</div>

{#snippet userTiming()}
  <Panel title="User Timing">
    {#if !marks.length && !measures.length}<p>No user timing data: the page did not emit any performance.mark() or performance.measure() entries.</p>{/if}
    {#if measures.length}<details class="metric-disclosure" open={measures.length <= 10}><summary>Measures · {measures.length}</summary>
      <DataTable rows={measures} label="User Timing measures" rowKey={row => row.id} expandable={false} showFiltering={false} showPagination={false} columns={[
        {key:'name',label:'Name'}, {key:'startTime',label:'Start',format:value=>timing(value)}, {key:'duration',label:'Duration',format:value=>timing(value)},
      ]}/>
    </details>{/if}
    {#if marks.length}<details class="metric-disclosure" open={marks.length <= 10}><summary>Marks · {marks.length}</summary>
      <DataTable rows={marks} label="User Timing marks" rowKey={row => row.id} expandable={false} showFiltering={false} showPagination={false} columns={[
        {key:'name',label:'Name'}, {key:'startTime',label:'Start',format:value=>timing(value)},
      ]}/>
    </details>{/if}
  </Panel>
{/snippet}

{#snippet layoutShiftEvents()}
  <Panel title="Layout shift events" subtitle={interaction ? 'Every recorded shift in this action, including shifts after recent input.' : windowedCls ? 'CLS uses the highest-scoring session window. Shifts after recent input are excluded.' : 'Recent-input shifts are shown for diagnosis and excluded from the CLS score.'}>
    <DataTable rows={shifts} label="Recorded layout shifts" rowKey={row => row.id} emptyLabel="No layout shift events recorded." showFiltering={false} showPagination={false} columns={[
      {key:'startTime',label:'Start',format:value=>timing(value)}, {key:'value',label:'Shift value',format:value=>finite(value) ? value.toFixed(4) : 'Unavailable'},
      {key:'hadRecentInput',label:'Recent input',format:value=>value ? 'Yes' : 'No'}, {key:'included',label:windowedCls ? 'Eligible for CLS' : 'Included in CLS',format:value=>interaction ? 'Not applicable to interval' : value ? 'Yes' : 'No'},
    ]}>
      {#snippet detail(row)}<InlineDetails title="Shift source rectangles" data={row.sources ?? {message:'Source attribution was not recorded.'}}/>{/snippet}
    </DataTable>
  </Panel>
{/snippet}

<style>
  .metrics-flow {display:grid;gap:var(--space-4);min-width:0;}
  p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .scope-note {margin-top:var(--space-3);}
  h4,h5 {margin:0;color:var(--ink);font-size:var(--font-size-control);font-weight:var(--font-weight-label);}
  .navigation-scroll {min-width:0;width:100%;overflow-x:auto;padding-top:var(--space-3);}
  .navigation-scroll:focus-visible {outline:var(--control-focus-outline);outline-offset:var(--control-focus-offset);}
  .navigation-diagram {display:grid;grid-template-columns:minmax(0,1fr);width:100%;min-width:960px;}
  .timing-track {box-sizing:border-box;min-width:0;width:100%;padding-bottom:var(--space-5);}
  .timing-track-heading {display:flex;align-items:baseline;flex-wrap:wrap;gap:var(--space-2) var(--space-3);margin-bottom:var(--space-3);}
  .timing-range {color:var(--muted);font-size:var(--font-size-ui);font-variant-numeric:tabular-nums;white-space:nowrap;}
  .tick-area {position:relative;height:9rem;}
  .timing-tick {position:absolute;bottom:0;display:flex;align-items:stretch;gap:var(--space-1);color:var(--tick-color);z-index:2;pointer-events:none;}
  .timing-tick.align-right {flex-direction:row-reverse;transform:translateX(-100%);text-align:right;}
  .tick-stem {display:block;align-self:stretch;width:1px;flex-shrink:0;background:var(--tick-color);}
  .tick-label {display:grid;align-content:start;gap:var(--space-1);white-space:nowrap;line-height:var(--line-height-meta);font-size:var(--font-size-meta);}
  .tick-label strong {font-family:var(--font-mono);font-weight:var(--font-weight-label);}
  .timing-tick.is-highlighted {z-index:4;}
  .timing-tick.is-highlighted .tick-label {background:var(--selected);color:var(--selected-ink);outline:1px solid var(--line-strong);}
  .timing-bracket {position:absolute;bottom:var(--space-2);height:var(--space-2);border-left:1px solid var(--tick-color);border-bottom:1px solid var(--tick-color);opacity:0;pointer-events:none;}
  .timing-bracket.is-highlighted {opacity:1;}
  .timing-bar {position:relative;height:var(--space-5);background:var(--surface-sunken);border:1px solid var(--line);border-radius:var(--radius-sm);}
  .timing-span {position:absolute;top:0;bottom:0;min-width:2px;border-right:2px solid var(--surface);border-radius:var(--radius-sm);}
  .axis-line {position:absolute;top:0;bottom:0;width:1px;background:var(--line-strong);}
  .timing-axis {display:flex;justify-content:space-between;gap:var(--space-2);margin-top:var(--space-1);color:var(--muted);font-size:var(--font-size-meta);font-variant-numeric:tabular-nums;}
  .timing-legend {display:grid;gap:var(--space-3);padding-top:var(--space-3);border-top:1px solid var(--line);}
  .legend-items {display:flex;flex-wrap:wrap;gap:var(--space-2) var(--space-4);list-style:none;margin:0;padding:0;}
  .legend-items li {display:flex;align-items:center;gap:var(--space-2);color:var(--ink);font-size:var(--font-size-ui);}
  .legend-swatch {display:inline-block;width:var(--space-3);height:var(--space-3);border-radius:var(--radius-sm);flex-shrink:0;}
  .legend-secondary {font-size:var(--font-size-nested);opacity:0.85;}
  .metric-disclosure {margin-top:var(--space-4);min-width:0;}
  .metric-disclosure summary {margin-bottom:var(--space-3);color:var(--ink);font-size:var(--font-size-control);font-weight:var(--font-weight-label);cursor:pointer;}
  .metric-disclosure .scope-note {margin:0 0 var(--space-3);}
  @media(max-width:650px) {.legend-secondary {display:none;}}
</style>
