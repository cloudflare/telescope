import { enhance } from '$app/forms';
import { adminSubmit, usesExternalFormTarget, type AdminSubmissionOptions } from './admin-submission.ts';
import { useRequestActivity } from './request-activity.svelte.ts';

/** Shared progressive submission: prevent duplicate writes and retain drafts on failure. */
export function adminFormEnhancer(options: AdminSubmissionOptions) {
  const activity = useRequestActivity();
  return (form: HTMLFormElement) => {
    let finish: (()=>void) | undefined;
    // Let preview submissions open a separate document without replacing the editor draft.
    const nativeTarget = (event: SubmitEvent) => {
      if (usesExternalFormTarget(form.target, (event.submitter as HTMLButtonElement | null)?.formTarget)) {
        if (options.blocked() || activity?.busy) event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    form.addEventListener('submit', nativeTarget);
    const enhanced = enhance(form, adminSubmit({...options,
      blocked:()=>options.blocked() || !!activity?.busy,
      pending:value=>{
        if(value)finish=activity?.begin();
        else {finish?.();finish=undefined;}
        options.pending(value);
      },
    }));
    return { destroy() { finish?.();form.removeEventListener('submit', nativeTarget); enhanced.destroy(); } };
  };
}
