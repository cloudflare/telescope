import { appRoutes } from '../../host/routes.ts';

export const USER_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
export type UserPageSize = (typeof USER_PAGE_SIZE_OPTIONS)[number];

export const USER_ROW_CLICK_MODE_OPTIONS = ["expand", "drawer"] as const;
export type UserRowClickMode = (typeof USER_ROW_CLICK_MODE_OPTIONS)[number];

export const USER_DEFAULT_LOOKBACK_OPTIONS = [
  "1h",
  "3h",
  "6h",
  "12h",
  "24h",
  "3d",
  "7d",
  "30d",
] as const;
export type UserDefaultLookback = (typeof USER_DEFAULT_LOOKBACK_OPTIONS)[number];

/** Literal display codes: mm is month, DD is day, MM is minute; hh uses a 24-hour clock. */
export const USER_DATE_FORMAT_OPTIONS = [
  "mm/DD/yyyy hh:MM:ss",
  "mm/DD hh:MM:ss",
  "DD/mm hh:MM:ss",
  "DD/mm/yyyy hh:MM:ss",
] as const;
export type UserDateFormat = (typeof USER_DATE_FORMAT_OPTIONS)[number];

/**
 * Safe operator destinations a user may choose as their post-login landing page.
 * Keep this list intentionally static: arbitrary or privileged redirects are not
 * persisted as account preferences.
 */
export const USER_LANDING_PAGE_OPTIONS = appRoutes
  // The REST v1 preference contract predates some v13 destinations.
  .filter(route => route.area === 'operator' && route.menu !== false &&
    ['/investigate', '/investigate/threads', '/observe', '/observe/traces', '/observe/logs', '/observe/metrics', '/events', '/rum', '/rum/sessions', '/rum/journeys'].includes(route.href))
  .map(route => ({ value: route.href, label: `${route.group} / ${route.label}` }));
export type UserLandingPage = (typeof USER_LANDING_PAGE_OPTIONS)[number]["value"];

export interface UserPreferences {
  page_size: UserPageSize;
  row_click_mode: UserRowClickMode;
  default_lookback: UserDefaultLookback;
  landing_page: UserLandingPage;
  default_tenant_id: string | null;
  marketing_email_opt_in: boolean;
  timezone: string;
  date_format: UserDateFormat;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  page_size: 50,
  row_click_mode: "expand",
  default_lookback: "1h",
  landing_page: "/investigate",
  default_tenant_id: null,
  marketing_email_opt_in: false,
  timezone: "UTC",
  date_format: "mm/DD/yyyy hh:MM:ss",
};

export function isUserPageSize(value: unknown): value is UserPageSize {
  return USER_PAGE_SIZE_OPTIONS.includes(value as UserPageSize);
}

export function isUserRowClickMode(value: unknown): value is UserRowClickMode {
  return USER_ROW_CLICK_MODE_OPTIONS.includes(value as UserRowClickMode);
}

export function isUserDefaultLookback(value: unknown): value is UserDefaultLookback {
  return USER_DEFAULT_LOOKBACK_OPTIONS.includes(value as UserDefaultLookback);
}

export function isUserLandingPage(value: unknown): value is UserLandingPage {
  return USER_LANDING_PAGE_OPTIONS.some((option) => option.value === value);
}

export function isUserDateFormat(value: unknown): value is UserDateFormat {
  return USER_DATE_FORMAT_OPTIONS.includes(value as UserDateFormat);
}

export function isUserTimeZone(value: unknown): value is string {
  // Intl also accepts numeric offsets in newer runtimes; account preferences
  // use named IANA zones (including UTC and supported legacy aliases) instead.
  if (typeof value !== "string" || value.length > 256
    || !/^[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)*$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Defensive normalization for sessions created by tests or older installations. */
export function normalizeUserPreferences(
  value: Partial<Record<keyof UserPreferences, unknown>> | null | undefined,
): UserPreferences {
  return {
    page_size: isUserPageSize(value?.page_size)
      ? value.page_size
      : DEFAULT_USER_PREFERENCES.page_size,
    row_click_mode: isUserRowClickMode(value?.row_click_mode)
      ? value.row_click_mode
      : DEFAULT_USER_PREFERENCES.row_click_mode,
    default_lookback: isUserDefaultLookback(value?.default_lookback)
      ? value.default_lookback
      : DEFAULT_USER_PREFERENCES.default_lookback,
    landing_page: isUserLandingPage(value?.landing_page)
      ? value.landing_page
      : value?.landing_page === "/rum/funnels" ? "/rum/journeys" : DEFAULT_USER_PREFERENCES.landing_page,
    default_tenant_id:
      typeof value?.default_tenant_id === "string" && value.default_tenant_id
        ? value.default_tenant_id
        : null,
    marketing_email_opt_in:
      typeof value?.marketing_email_opt_in === "boolean"
        ? value.marketing_email_opt_in
        : DEFAULT_USER_PREFERENCES.marketing_email_opt_in,
    timezone: isUserTimeZone(value?.timezone)
      ? value.timezone
      : DEFAULT_USER_PREFERENCES.timezone,
    date_format: isUserDateFormat(value?.date_format)
      ? value.date_format
      : DEFAULT_USER_PREFERENCES.date_format,
  };
}
