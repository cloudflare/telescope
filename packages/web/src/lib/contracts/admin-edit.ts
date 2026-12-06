import { getContext, setContext } from 'svelte';
import type { AdminFeedback } from '../host/admin-action.ts';

export interface AdminEditForm {
  id: string;
  readonly pending: boolean;
  readonly disabled: boolean;
  readonly feedback?: AdminFeedback | null;
}

interface AdminEditContext {
  register(form: AdminEditForm): () => void;
  submit(): void;
}

const ADMIN_EDIT = Symbol('admin-edit');
export const provideAdminEdit = (editor: AdminEditContext) => setContext(ADMIN_EDIT, editor);
export const useAdminEdit = () => getContext<AdminEditContext | undefined>(ADMIN_EDIT);
