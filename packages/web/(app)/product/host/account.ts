import type { HostSession } from './session.ts';
import type { UserPreferences } from '../../../src/lib/contracts/user-preferences.ts';

export type AccountSection = 'organization' | 'profile' | 'preferences' | 'marketing' | 'notifications' | 'key';
export interface PersonalApiKey { id: string; label: string | null; status: 'active' | 'disabled' | 'revoked'; created_at: string }
export interface NotificationSettings { overage_notify_email: boolean; overage_notify_pct: number | null }
/** Shared account page data; loaders supply the authenticated account and its editable settings. */
export interface ProfilePageData {
  session: HostSession | null;
  user: HostSession['user'];
  preferences: UserPreferences;
  organizations: Array<{ id: string; name: string }>;
  key: PersonalApiKey | null;
  keyError?: string | null;
  canNotify: boolean;
  notifications?: NotificationSettings | null;
  notificationError?: string | null;
  demoMode: boolean;
}
export interface AccountResult {
  section: AccountSection;
  message?: string;
  error?: string;
  user?: HostSession['user'];
  preferences?: UserPreferences;
  key?: PersonalApiKey | null;
  token?: string;
  notifications?: NotificationSettings;
}
