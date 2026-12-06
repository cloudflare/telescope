import type { SubmitFunction } from '@sveltejs/kit';

export interface AdminSubmissionOptions {
  blocked(): boolean;
  pending(value: boolean): void;
  onSuccess?: (data: Record<string, unknown> | undefined) => void;
  onRedirect?: () => void;
}

/** Retain drafts on failure and finish navigation before notifying the host. */
export function adminSubmit(options: AdminSubmissionOptions): SubmitFunction {
  return ({ cancel }) => {
    if (options.blocked()) { cancel(); return; }
    options.pending(true);
    return async ({ result, update }) => {
      try {
        await update({ reset: false });
        if (result.type === 'success') options.onSuccess?.(result.data);
        if (result.type === 'redirect') options.onRedirect?.();
      } finally { options.pending(false); }
    };
  };
}

/** Preview submissions to another browsing context must retain native behavior. */
export function usesExternalFormTarget(formTarget: string, submitterTarget?: string): boolean {
  const target = submitterTarget || formTarget;
  return !!target && target !== '_self';
}
