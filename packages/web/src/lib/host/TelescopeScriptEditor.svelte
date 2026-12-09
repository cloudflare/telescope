<script lang="ts">
  import ButtonGroup from '@corridora/design-system/components/ButtonGroup.svelte';
  import ExpandableOverlay from '@corridora/design-system/components/ExpandableOverlay.svelte';
  import FormField from '@corridora/design-system/components/FormField.svelte';
  import SelectField from '@corridora/design-system/components/SelectField.svelte';
  import TextField from '@corridora/design-system/components/TextField.svelte';

  type ScriptStep = { type: 'navigate'; url: string } | { type: 'click' | 'wait'; selector: string };
  type StepInput = { type: ScriptStep['type']; value: string };
  type DraftStep = StepInput & { id: number };
  type TextParseResult = { steps: ScriptStep[]; error?: never } | { steps: null; error: string };

  let { steps = $bindable<ScriptStep[] | null>([]), disabled = false,
    maxSteps, maxStepValueLength, parseSteps, parseText, formatText }: {
    steps?: ScriptStep[] | null;
    disabled?: boolean;
    maxSteps: number;
    maxStepValueLength: number;
    parseSteps: (value: unknown) => ScriptStep[] | null;
    parseText: (text: string) => TextParseResult;
    formatText: (steps: readonly StepInput[]) => string;
  } = $props();

  const stepTypes: { value: ScriptStep['type']; label: string }[] = [
    { value: 'navigate', label: 'Navigate' },
    { value: 'click', label: 'Click' },
    { value: 'wait', label: 'Wait for an element' },
  ];
  const uid = $props.id();
  const textId = `${uid}-script`;
  let nextStep = 0;
  let draft = $state<DraftStep[]>([]);
  let scriptText = $state('');
  let textError = $state('');
  let adding = $state(false);
  let addTrigger = $state<HTMLButtonElement>();
  let newStep = $state<StepInput>({ type: 'navigate', value: '' });
  const canAdd = $derived(!disabled && !textError && draft.length < maxSteps && !!newStep.value.trim() && !!parseSteps([toStep(newStep)]));
  const guidedDisabled = $derived(disabled || !!textError);
  const textHint = $derived(textError ? 'Correct the script text to edit with the guided controls.' : 'Use one command per line. Blank lines are allowed.');

  function toStep({ type, value }: StepInput): ScriptStep {
    return type === 'navigate' ? { type, url: value.trim() } : { type, selector: value.trim() };
  }

  function syncGuided() {
    steps = parseSteps(draft.map(toStep));
    scriptText = formatText(draft);
  }

  function addStep() {
    if (!canAdd) return;
    draft.push({ id: ++nextStep, ...newStep, value: newStep.value.trim() });
    syncGuided();
    adding = false;
  }

  function openAddStep() {
    newStep = { type: 'navigate', value: '' };
    adding = true;
  }

  function addOnEnter(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.getAttribute('role') !== 'combobox') {
      event.preventDefault();
      addStep();
    }
  }

  function removeStep(step: DraftStep) {
    draft = draft.filter(item => item.id !== step.id);
    syncGuided();
  }

  function changeStepType(step: DraftStep, value: string) {
    const type = stepTypes.find(option => option.value === value)?.value;
    if (!type || type === step.type) return;
    if (step.type === 'navigate' || type === 'navigate') step.value = '';
    step.type = type;
    syncGuided();
  }

  function changeStepValue(step: DraftStep, value: string) {
    step.value = value;
    syncGuided();
  }

  function changeText(value: string) {
    scriptText = value;
    const result = parseText(value);
    steps = result.steps;
    textError = result.error ?? '';
    if (result.steps) {
      draft = result.steps.map((step, index) => ({
        id: draft[index]?.id ?? ++nextStep,
        type: step.type,
        value: step.type === 'navigate' ? step.url : step.selector,
      }));
    }
  }

  function guidedError(step: StepInput): string {
    if (!step.value.trim() || parseSteps([toStep(step)])) return '';
    return step.type === 'navigate'
      ? 'Enter an HTTP(S) URL or a path starting with a single slash.'
      : 'Enter a valid CSS selector.';
  }
</script>

<fieldset>
  <legend>Scripted steps</legend>
  <div class="editors">
    <div class="guided" role="group" aria-label="Guided steps">
      {#each draft as step, index (step.id)}
        <fieldset>
          <legend>Step {index + 1}</legend>
          <div class="step">
            <SelectField label="Action" value={step.type} options={stepTypes} disabled={guidedDisabled}
              onchange={value => changeStepType(step, value)}/>
            <TextField label={step.type === 'navigate' ? 'Page URL or path' : 'CSS selector'} value={step.value}
              maxlength={maxStepValueLength} placeholder={step.type === 'navigate' ? '/products' : '#checkout'}
              error={guidedError(step)} required disabled={guidedDisabled}
              oninput={value => changeStepValue(step, value)}/>
            <button type="button" class="btn-secondary" disabled={guidedDisabled} aria-label={`Remove step ${index + 1}`}
              onclick={() => removeStep(step)}>Remove</button>
          </div>
        </fieldset>
      {/each}
      <ButtonGroup label="Script actions" align="start">
        <ExpandableOverlay label="Add step" title="Add script step" bind:open={adding} modal triggerElement={addTrigger}>
          {#snippet trigger()}
            <button type="button" class="btn-secondary" bind:this={addTrigger} aria-haspopup="dialog" aria-expanded={adding}
              disabled={guidedDisabled || draft.length >= maxSteps} onclick={openAddStep}>Add step</button>
          {/snippet}
          <div class="new-step" role="group" aria-label="New script step">
            <SelectField label="Action" bind:value={newStep.type} options={stepTypes}
              onchange={value => { newStep = { type: value as ScriptStep['type'], value: '' }; }}/>
            <TextField label={newStep.type === 'navigate' ? 'Page URL or path' : 'CSS selector'} bind:value={newStep.value}
              maxlength={maxStepValueLength} placeholder={newStep.type === 'navigate' ? '/products' : '#checkout'}
              error={guidedError(newStep)} onkeydown={addOnEnter}/>
          </div>
          {#snippet actions()}
            <button type="button" class="btn-secondary" onclick={() => { adding = false; }}>Cancel</button>
            <button type="button" data-tone="primary" disabled={!canAdd} onclick={addStep}>Add step</button>
          {/snippet}
        </ExpandableOverlay>
      </ButtonGroup>
    </div>
    <FormField hintDisplay="tooltip" id={textId} label="Script text" hint={textHint} error={textError}>
      <textarea id={textId} class="script-text" value={scriptText} rows={5} spellcheck={false} {disabled}
        placeholder={'navigate /products\nclick #checkout\nwait .summary'}
        aria-invalid={!!textError || undefined} aria-describedby={`${textId}-hint${textError ? ` ${textId}-error` : ''}`}
        oninput={event => changeText(event.currentTarget.value)}></textarea>
    </FormField>
  </div>
</fieldset>

<style>
  fieldset { min-width: 0; margin: 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius); }
  .editors, .guided, .step, .new-step { display: grid; gap: var(--space-3); min-width: 0; }
  .step { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto; align-items: end; }
  textarea.script-text { box-sizing: border-box; width: 100%; resize: vertical; font-family: var(--font-mono); }
  @media (max-width: 640px) { .step { grid-template-columns: 1fr; } }
</style>
