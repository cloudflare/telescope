<script lang="ts">
  import Panel from '@corridora/design-system/components/Panel.svelte';
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import FormField from '@corridora/design-system/components/FormField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import StatusBadge from '@corridora/design-system/components/StatusBadge.svelte';
  import ExpandableOverlay from '@corridora/design-system/components/ExpandableOverlay.svelte';
  import type { ReportCapture } from './types.ts';

  let { capture }: { capture: ReportCapture } = $props();
  const uid = $props.id();
  let selectedIndex = $state(0);
  let playbackSpeed = $state('1');
  let frameOpen = $state(false);
  let frameTrigger = $state<HTMLElement>();
  let video = $state<HTMLVideoElement>();
  let sessionVideo = $state<HTMLVideoElement>();
  let videoError = $state(false);
  let sessionError = $state(false);
  let failedFrames = $state<string[]>([]);

  const scoped = $derived(!!capture.step || !!capture.artifactBase);
  const stepMedia = $derived(capture.step?.media);
  const unavailableReason = $derived(scoped && stepMedia?.status !== 'available'
    ? stepMedia?.reason || 'Aligned media is unavailable for this step.' : '');
  const recording = $derived(unavailableReason ? null : capture.video);
  const frameRate = $derived.by(() => {
    const value = scoped ? stepMedia?.frameRate : capture.config?.options?.frameRate;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 1;
  });
  const fcp = $derived(capture.metrics?.paintTiming?.find(entry => entry.name === 'first-contentful-paint')?.startTime);
  const lcp = $derived.by(() => {
    const entry = capture.metrics?.largestContentfulPaint?.at(-1);
    return entry?.renderTime && entry.renderTime > 0 ? entry.renderTime : entry?.startTime;
  });
  const shifts = $derived(capture.metrics?.layoutShifts?.filter(entry => !entry.hadRecentInput) ?? []);
  const frames = $derived((unavailableReason ? [] : capture.frames)
    .filter(frame => Number.isFinite(frame.ms) && frame.ms >= 0 && !!(frame.src || frame.filename))
    .toSorted((left, right) => left.ms - right.ms)
    .map((frame, index) => ({
      ...frame, index, src: frame.src || frame.filename,
      isFcp: !scoped && fcp !== undefined && Math.abs(frame.ms - fcp) < 500 / frameRate,
      isLcp: !scoped && lcp !== undefined && Math.abs(frame.ms - lcp) < 500 / frameRate,
      hasShift: !scoped && shifts.some(shift => Math.abs(frame.ms - shift.startTime) < 500 / frameRate),
    })));
  const selectedFrame = $derived(frames[Math.min(selectedIndex, Math.max(0, frames.length - 1))]);
  const alignment = $derived(stepMedia?.status === 'available' ? stepMedia.alignment : undefined);

  $effect(() => {
    capture.frames; capture.artifactBase; capture.video; capture.fullSessionVideo;
    selectedIndex = 0; frameOpen = false; videoError = false; sessionError = false; failedFrames = [];
  });

  function formatTime(value: number): string {
    return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toFixed(2)} s`;
  }

  function selectFrame(index: number, seek = true): void {
    selectedIndex = Math.max(0, Math.min(index, frames.length - 1));
    const frame = frames[selectedIndex];
    if (seek && frame && video && !videoError && video.readyState > 0) {
      video.currentTime = Math.min(frame.ms / 1000, Number.isFinite(video.duration) ? video.duration : frame.ms / 1000);
    }
  }

  function openFrame(index: number, trigger: HTMLElement): void {
    frameTrigger = trigger;
    video?.pause();
    selectFrame(index);
    frameOpen = true;
  }

  function frameKey(event: KeyboardEvent, index: number): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1
      : event.key === 'Home' ? 0 : event.key === 'End' ? frames.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    selectFrame(next);
    document.getElementById(`${uid}-frame-${selectedIndex}`)?.focus();
  }

  function syncFrame(): void {
    if (!video || !frames.length) return;
    const time = video.currentTime * 1000;
    let nearest = 0;
    for (let index = 1; index < frames.length; index++) {
      if (Math.abs(frames[index].ms - time) < Math.abs(frames[nearest].ms - time)) nearest = index;
    }
    selectedIndex = nearest;
  }

  function setPlaybackSpeed(value: string): void {
    playbackSpeed = value;
    const rate = Number(value);
    if (!Number.isFinite(rate) || rate <= 0) return;
    if (video) video.playbackRate = rate;
    if (sessionVideo) sessionVideo.playbackRate = rate;
  }

  function jumpToStep(): void {
    if (!sessionVideo || !alignment || sessionVideo.readyState === 0) return;
    sessionVideo.currentTime = Math.min(alignment.videoStartMs / 1000,
      Number.isFinite(sessionVideo.duration) ? sessionVideo.duration : alignment.videoStartMs / 1000);
  }

  function failedFrame(src: string): void {
    if (!failedFrames.includes(src)) failedFrames = [...failedFrames, src];
  }
</script>

<div class="media-flow">
  {#if capture.sample}<p class="media-note">These are illustrative sample media artifacts, not a recording of a live browser run.</p>{/if}
  {#if unavailableReason}<p class="media-note" role="status">{unavailableReason}</p>{/if}
  {#if alignment}
    <p class="media-note">Frame times are relative to this step. Alignment uncertainty: ±{Math.ceil(alignment.uncertaintyMs)} ms.</p>
  {/if}

  <Panel title="Filmstrip Timeline" subtitle={scoped ? 'Captured frames use step-relative timestamps.' : 'Captured frames are shown relative to navigation start. FCP, LCP, and layout shifts are highlighted where available.'}>
    {#if frames.length}
      <div class="filmstrip-summary">
        <p>{frames.length} {frames.length === 1 ? 'frame' : 'frames'} · {frameRate} frames/s</p>
        {#if !scoped}<div class="frame-legend"><StatusBadge label="FCP" tone="warning" dot={false}/><StatusBadge label="LCP" tone="info" dot={false}/><StatusBadge label="Layout shift" tone="critical" dot={false}/></div>{/if}
      </div>
      <div class="filmstrip-scroll" role="region" aria-label="Captured filmstrip frames" tabindex="0">
        <ButtonGroup label="Inspect captured frames" align="start" compact wrap={false}>
          {#each frames as frame (frame.src)}
            <button type="button" id={`${uid}-frame-${frame.index}`} class="frame-trigger" class:selected={selectedIndex === frame.index}
              class:fcp={frame.isFcp} class:lcp={frame.isLcp} class:shift={frame.hasShift}
              style:height="auto" style:min-height="auto" style:max-height="none" style:padding="var(--space-2)"
              aria-label={`Inspect ${capture.sample ? 'illustrative' : 'captured'} frame at ${formatTime(frame.ms)}${frame.isFcp ? ', First Contentful Paint' : ''}${frame.isLcp ? ', Largest Contentful Paint' : ''}${frame.hasShift ? ', layout shift' : ''}`}
              aria-pressed={selectedIndex === frame.index} onclick={event => openFrame(frame.index, event.currentTarget)} onkeydown={event => frameKey(event, frame.index)}>
              <figure>
                {#if failedFrames.includes(frame.src)}<span class="failed-image">Frame unavailable</span>
                {:else}<img src={frame.src} alt={`${capture.sample ? 'Illustrative sample page' : 'Captured page'} at ${formatTime(frame.ms)}`} loading="eager" onerror={() => failedFrame(frame.src)}/>{/if}
                <figcaption><strong>{formatTime(frame.ms)}</strong><span class="frame-marks">{#if frame.isFcp}<StatusBadge label="FCP" tone="warning" dot={false}/>{/if}{#if frame.isLcp}<StatusBadge label="LCP" tone="info" dot={false}/>{/if}{#if frame.hasShift}<StatusBadge label="Shift" tone="critical" dot={false}/>{/if}</span></figcaption>
              </figure>
            </button>
          {/each}
        </ButtonGroup>
      </div>
      <div class="frame-inspection">
        <FormField id={`${uid}-frame-position`} label="Inspect frame" hint={selectedFrame ? `Frame ${selectedIndex + 1} of ${frames.length} · ${formatTime(selectedFrame.ms)}` : ''}>
          <input id={`${uid}-frame-position`} type="range" min="0" max={frames.length - 1} step="1" value={selectedIndex}
            aria-valuetext={selectedFrame ? formatTime(selectedFrame.ms) : ''} aria-describedby={`${uid}-frame-position-hint`}
            oninput={event => selectFrame(event.currentTarget.valueAsNumber)}/>
        </FormField>
        <ButtonGroup label="Frame navigation" align="start" compact>
          <button type="button" disabled={selectedIndex === 0} onclick={() => selectFrame(selectedIndex - 1)}>Previous frame</button>
          <button type="button" disabled={selectedIndex >= frames.length - 1} onclick={() => selectFrame(selectedIndex + 1)}>Next frame</button>
        </ButtonGroup>
        <ExpandableOverlay label="Enlarge selected frame" title={selectedFrame ? `${capture.sample ? 'Illustrative' : 'Captured'} frame at ${formatTime(selectedFrame.ms)}` : 'Captured frame'} bind:open={frameOpen} modal triggerElement={frameTrigger} panelClass="expandable-overlay--wide">
          {#if selectedFrame}
            {#if failedFrames.includes(selectedFrame.src)}<p class="empty-media">This frame could not be loaded.</p>
            {:else}<img class="expanded-frame" src={selectedFrame.src} alt={`${capture.sample ? 'Illustrative sample page' : 'Captured page'} at ${formatTime(selectedFrame.ms)}`} onerror={event => failedFrame(event.currentTarget.getAttribute('src') || '')}/>{/if}
          {/if}
          {#snippet actions()}<ButtonGroup label="Enlarged frame navigation" align="between" compact>
            <button type="button" disabled={selectedIndex === 0} onclick={() => selectFrame(selectedIndex - 1)}>Previous</button>
            <span>{selectedFrame ? formatTime(selectedFrame.ms) : ''}</span>
            <button type="button" disabled={selectedIndex >= frames.length - 1} onclick={() => selectFrame(selectedIndex + 1)}>Next</button>
            <button type="button" onclick={() => frameOpen = false}>Close</button>
          </ButtonGroup>{/snippet}
        </ExpandableOverlay>
      </div>
    {:else}
      <p class="empty-media">No filmstrip frames available for this test.</p>
    {/if}
  </Panel>

  <Panel title={scoped ? 'Step Recording' : 'Page Load Recording'}>
    {#if recording}
      <video class="recording" bind:this={video} src={recording} controls preload="metadata"
        aria-label={scoped ? 'Captured step recording' : 'Captured page load recording'}
        onloadedmetadata={() => { videoError = false; setPlaybackSpeed(playbackSpeed); }} ontimeupdate={syncFrame} onerror={() => videoError = true}>
        <track kind="captions"/>
      </video>
      {#if videoError}<p class="media-error" role="alert">The video recording could not be loaded. Its artifact may be unavailable or use a format this browser cannot play.</p><ButtonGroup label="Recording recovery" align="start" compact><button type="button" onclick={() => { videoError = false; video?.load(); }}>Retry recording</button><a href={recording} download>Download recording</a></ButtonGroup>{/if}
    {:else}<p class="empty-media">No video recording available for this test.</p>{/if}
    {#if recording || capture.fullSessionVideo}
      <div class="playback-controls"><SelectField label="Playback speed" value={playbackSpeed} onchange={setPlaybackSpeed} options={[
        {value:'0.25',label:'0.25×'}, {value:'0.5',label:'0.5×'}, {value:'1',label:'1×'}, {value:'1.5',label:'1.5×'}, {value:'2',label:'2×'},
      ]}/></div>
    {/if}
  </Panel>

  {#if capture.fullSessionVideo}
    <Panel title="Full-session Recording">
      <p class="media-note">Includes setup and all steps.</p>
      <video class="recording" bind:this={sessionVideo} src={capture.fullSessionVideo} controls preload="metadata" aria-label="Full-session recording including setup and all steps"
        onloadedmetadata={() => { sessionError = false; setPlaybackSpeed(playbackSpeed); }} onerror={() => sessionError = true}>
        <track kind="captions"/>
      </video>
      {#if sessionError}<p class="media-error" role="alert">The full-session recording could not be loaded.</p>{/if}
      <ButtonGroup label="Full-session recording actions" align="start" compact>
        {#if alignment}<button type="button" disabled={sessionError} onclick={jumpToStep}>Jump to selected step</button>{/if}
        <a href={capture.fullSessionVideo} download>Download full-session recording</a>
      </ButtonGroup>
    </Panel>
  {/if}
</div>

<style>
  .media-flow {display:grid;gap:var(--space-5);min-width:0;}
  .media-note,.empty-media,.filmstrip-summary p {margin:0;color:var(--muted);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  .media-note {margin-bottom:var(--space-3);}
  .empty-media {padding:var(--space-8) var(--space-4);text-align:center;background:var(--surface-sunken);border:1px solid var(--line);border-radius:var(--radius);}
  .filmstrip-summary {display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-4);margin-bottom:var(--space-4);}
  .frame-legend {display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-2);margin-left:auto;}
  .filmstrip-scroll {overflow-x:auto;max-width:100%;padding:var(--space-3);border:1px solid var(--line);border-radius:var(--radius);background:var(--surface-sunken);}
  .frame-trigger {align-self:stretch;min-width:120px;max-width:190px;border:2px solid var(--line);}
  .frame-trigger.fcp {border-color:var(--theme-warning);}
  .frame-trigger.lcp {border-color:var(--link);}
  .frame-trigger.shift {border-color:var(--theme-danger);}
  .frame-trigger.selected {outline:2px solid var(--focus);outline-offset:2px;}
  figure {display:grid;gap:var(--space-2);margin:0;}
  figure img,.failed-image {display:block;width:160px;height:100px;object-fit:contain;background:var(--surface);border-radius:var(--radius-sm);}
  .failed-image {display:grid;place-items:center;white-space:normal;color:var(--muted);font-size:var(--font-size-ui);}
  figcaption {display:grid;gap:var(--space-2);font-family:var(--font-mono);font-size:var(--font-size-nested);color:var(--ink);text-align:center;}
  .frame-marks {display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:var(--space-1);min-height:var(--space-5);}
  .frame-inspection {display:grid;gap:var(--space-4);margin-top:var(--space-5);}
  .expanded-frame {display:block;max-width:100%;max-height:65vh;margin:0 auto;object-fit:contain;}
  .recording {display:block;width:100%;max-height:70vh;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface-sunken);}
  .playback-controls {max-width:220px;margin-top:var(--space-4);}
  .media-error {color:var(--theme-danger);font-size:var(--font-size-ui);line-height:var(--line-height-lead);}
  @media(max-width:650px) {.frame-legend {margin-left:0;}.filmstrip-summary {align-items:start;flex-direction:column;}.filmstrip-scroll {padding:var(--space-2);}}
</style>
