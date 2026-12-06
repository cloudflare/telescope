<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { AdminFeedback } from '../../host/admin-action.ts';
  import { useRequestActivity, WAIT_FOR_DATA } from '../../host/request-activity.svelte.ts';
  import { provideAdminEdit, type AdminEditForm } from '../admin-edit.ts';
  import AdminForm from './AdminForm.svelte';
  import ExpandableOverlay from '@corridora/design-system/components/ExpandableOverlay.svelte';

  let {
    label,
    title = label,
    triggerLabel = label,
    submitLabel = 'Save',
    pendingLabel = 'Saving…',
    open = $bindable(false),
    children,
    trigger,
    triggerElement,
    action,
    hiddenFields = {},
    pending = false,
    disabled = false,
    feedback,
    enhance,
    enctype,
  }: {
    label: string;
    title?: string;
    triggerLabel?: string;
    submitLabel?: string;
    pendingLabel?: string;
    open?: boolean;
    children: Snippet;
    trigger?: Snippet;
    triggerElement?: HTMLElement;
    /** Omit when composing an existing AdminForm or editor component. */
    action?: string;
    hiddenFields?: Record<string, string>;
    pending?: boolean;
    disabled?: boolean;
    feedback?: AdminFeedback | null;
    enhance?: (form: HTMLFormElement) => { destroy(): void } | void;
    enctype?: 'application/x-www-form-urlencoded' | 'multipart/form-data';
  } = $props();

  const activity = useRequestActivity();
  let form = $state.raw<AdminEditForm>();
  let submitted = $state(false);
  const busy = $derived(pending || !!form?.pending);
  const blocked = $derived(disabled || !!form?.disabled || busy || !!activity?.busy);

  provideAdminEdit({
    register(current) {
      form = current;
      return () => { if (form === current) form = undefined; };
    },
    submit() { submitted = true; },
  });

  $effect(() => {
    if (feedback && feedback.kind !== 'success') open = true;
  });
  $effect(() => {
    const result = form?.feedback ?? feedback;
    if (submitted && !busy && result?.kind === 'success') {
      submitted = false;
      open = false;
    }
  });
  $effect(() => { if (!open) submitted = false; });
</script>

<ExpandableOverlay label={triggerLabel} {title} modal bind:open {trigger} {triggerElement}>
  {#if action}
    <AdminForm {action} {label} {hiddenFields} {pending} {disabled} {feedback} {enhance} {enctype}>
      {@render children()}
    </AdminForm>
  {:else}
    <div class="admin-edit-content">{@render children()}</div>
  {/if}
  {#snippet actions()}
    <button type="submit" class="save" data-tone="primary" data-backend-control form={form?.id}
      disabled={!form || blocked} aria-busy={busy || undefined} title={activity?.busy ? WAIT_FOR_DATA : undefined}>
      {busy ? pendingLabel : submitLabel}
    </button>
    <button type="button" class="btn-secondary" disabled={busy} onclick={() => open = false}>Cancel</button>
  {/snippet}
</ExpandableOverlay>

<style>
  .admin-edit-content { display: grid; gap: var(--space-4, 16px); min-width: 0; }
</style>
