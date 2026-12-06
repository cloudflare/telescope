<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { AdminFeedback } from '../../host/admin-action.ts';
  import FormActions from '@corridora/design-system/components/FormActions.svelte';
  import AuthFeedback from '@corridora/design-system/components/AuthFeedback.svelte';
  import { useAdminEdit } from '../admin-edit.ts';
  let { action, label, children, hiddenFields = {}, pending = false, disabled = false,
    feedback, submitLabel = 'Save', enhance, enctype, compact = false }: {
    action: string; label: string; children: Snippet; hiddenFields?: Record<string, string>;
    pending?: boolean; disabled?: boolean; feedback?: AdminFeedback | null; submitLabel?: string;
    enhance?: (form: HTMLFormElement) => { destroy(): void } | void;
    enctype?: 'application/x-www-form-urlencoded' | 'multipart/form-data';
    compact?: boolean;
  } = $props();
  function attach(form: HTMLFormElement) { return enhance?.(form); }
  const id = $props.id();
  const editor = useAdminEdit();
  $effect(() => {
    return editor?.register({ id,
      get pending() { return pending; },
      get disabled() { return disabled; },
      get feedback() { return feedback; },
    });
  });
</script>
<form {id} method="POST" {action} {enctype} rel="noopener" aria-label={label} aria-busy={pending} class:compact class:editor={!!editor} use:attach onsubmit={() => editor?.submit()}>
  {#each Object.entries(hiddenFields) as [name, value]}<input type="hidden" {name} {value}/>{/each}
  <fieldset disabled={pending || disabled}>{@render children()}</fieldset>
  {#if editor}
    {#if feedback}<AuthFeedback message={feedback.message} tone={feedback.kind === 'success' ? 'success' : 'error'}/>{/if}
  {:else}
  <FormActions busy={pending} {disabled} {submitLabel} reset={false}
    error={feedback?.kind !== 'success' ? feedback?.message ?? '' : ''}
    message={feedback?.kind === 'success' ? feedback.message : ''}/>
  {/if}
</form>
<style>
  form.editor { display: grid; gap: var(--space-4, 16px); min-width: 0; }
  fieldset { display: grid; gap: 16px; min-width: 0; border: 0; padding: 0; margin: 0; }
  form.compact { display: inline-flex; align-items: center; gap: var(--space-2, 8px); }
  form.compact > fieldset:empty { display: none; }
  form.compact > :global(.form-actions) { margin-top: 0; }
</style>
