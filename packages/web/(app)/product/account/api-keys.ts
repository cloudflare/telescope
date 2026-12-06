import type { AdminFeedback } from '../host/admin-action.ts';
import type { AdminResource } from '../host/admin-data.ts';
import type { AdminListPage } from '../host/admin-list.ts';
import type { PlatformKey, PlatformKeyChange, PlatformKeyKind, PlatformKeyValues } from '../host/platform-keys.ts';

/** Server-validated key metadata and edit capability for the selected organization. */
export interface ApiKeysPageData {
  kind: PlatformKeyKind;
  organizationId: string;
  canEdit: boolean;
  resource: AdminResource<AdminListPage<PlatformKey>>;
}

/** One-time secrets may arrive only through a scoped, successful action result. */
export interface ApiKeysPageFormData {
  operation: string;
  kind: PlatformKeyKind;
  organizationId: string;
  feedback: AdminFeedback;
  values?: PlatformKeyValues;
  data?: PlatformKeyChange;
}
export type ApiKeysPageForm = ApiKeysPageFormData | null;

export interface ApiKeysPageProps {
  data: ApiKeysPageData;
  form?: ApiKeysPageForm;
  pathname?: string;
  allowedKinds?: readonly PlatformKeyKind[];
  pageTitle?: string;
}
