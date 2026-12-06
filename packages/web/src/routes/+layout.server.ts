import { base } from "$app/paths";
import { env } from "$env/dynamic/private";
import { env as publicEnv } from "$env/dynamic/public";
import { error } from "@sveltejs/kit";
import {
  telescopeWorkspaceHref,
  telescopeWorkspaceQuery,
  telescopeWorkspaces,
} from "../lib/host/telescope-workspace.ts";
import { isTelescopeAuthPage, safeTelescopeRedirect, telescopeAuthHref } from "../lib/auth.ts";
import { telescopeRoutePath } from "../lib/location-paths.ts";
import { RETURN_COOKIE } from "../lib/server/auth.ts";
import { clientTelemetryConfig, canReportClientTiming } from "../lib/server/client-telemetry.ts";
import {
  localControllerEnabled,
  managedAgentMetadata,
  runLocationCentralHref,
  runLocationEnabled,
  runLocationPage,
} from "../lib/server/local-controller.ts";
import { managedRunLocation } from "../lib/server/managed-runs.ts";
import { runLocationLoginHref } from "../lib/server/sign-in.ts";
import { localBrowserInventory } from "../lib/server/browser-inventory.ts";
import type { LayoutServerLoad } from "./$types.ts";

/** Supplies the shared account profile and Telescope account destinations. */
export const load: LayoutServerLoad = async (event) => {
  const { locals, url, cookies } = event;
  const runLocation = runLocationEnabled(env);
  const centralHref = runLocation ? runLocationCentralHref(env) : "";
  const managedRun = managedRunLocation(env);
  const telescopeMemberships = telescopeWorkspaces(locals.session?.tenants);
  let telescopeWorkspace: string | undefined;
  if (managedRun && runLocationPage(telescopeRoutePath(url.pathname.replace(/\/$/, ""), base))) {
    try {
      telescopeWorkspace = telescopeWorkspaceQuery(url.searchParams);
    } catch {
      error(400, "Choose a valid workspace.");
    }
    if (telescopeWorkspace && !telescopeMemberships.some((item) => item.id === telescopeWorkspace))
      error(403, "You do not have access to this workspace.");
  }
  const inventory = localBrowserInventory(env);
  const returnTo = safeTelescopeRedirect(
    url.searchParams.get("redirect") ||
      (isTelescopeAuthPage(url.pathname) ? cookies.get(RETURN_COOKIE) : url.pathname + url.search),
  );
  const loginHref = runLocation
    ? runLocationLoginHref(
        event,
        env.CORRIDORA_DASHBOARD_URL,
        url.pathname.replace(/\/$/, "") + url.search,
        base,
      )
    : telescopeAuthHref("login", returnTo);
  const registrationHref = runLocation
    ? new URL(
        `/signup?${new URLSearchParams({
          product: "cbt",
          redirect: new URL(loginHref).searchParams.get("redirect") ?? "/cbt/locations",
        })}`,
        loginHref,
      ).href
    : telescopeAuthHref("signup", returnTo);
  if (isTelescopeAuthPage(url.pathname) && url.searchParams.has("redirect")) {
    cookies.set(RETURN_COOKIE, returnTo, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      maxAge: 86_400,
    });
  }
  return {
    localControllerEnabled: !managedRun && localControllerEnabled(env),
    managedRunLocation: managedRun,
    telescopeClientTelemetryEnabled:
      url.searchParams.get("otel") !== "0" &&
      canReportClientTiming(locals.session, runLocation) &&
      clientTelemetryConfig(env) !== null,
    runLocation,
    runLocationCentralHref: centralHref,
    runTestHref: runLocation
      ? telescopeWorkspaceHref(new URL("/cbt/locations", centralHref).href, telescopeWorkspace)
      : "/cbt/locations",
    telescopeWorkspace,
    telescopeMemberships,
    localBrowser: inventory.defaultBrowser,
    localBrowsers: inventory.browsers,
    managedAgent:
      managedRun &&
      locals.session &&
      runLocationPage(telescopeRoutePath(url.pathname.replace(/\/$/, ""), base))
        ? await managedAgentMetadata(env)
        : { optionsVersion: 0, devices: [] },
    session: locals.session,
    sessionError: locals.sessionError,
    authReturnTo: returnTo,
    profileHref: runLocation
      ? new URL("/settings", env.CORRIDORA_DASHBOARD_URL || "https://app.corridora.ai").href
      : "/cbt/profile",
    apiKeysHref: runLocation
      ? new URL("/platform/keys", env.CORRIDORA_DASHBOARD_URL || "https://app.corridora.ai").href
      : "/cbt/keys",
    loginHref,
    registrationHref,
    logoutHref: telescopeAuthHref("logout", "/cbt"),
    authConfig: {
      passwordLoginEnabled: true,
      signupUrl: registrationHref,
      alternativeLoginUrl: "",
      turnstileSiteKey:
        env.CORRIDORA_TURNSTILE_SITE_KEY || publicEnv.PUBLIC_TURNSTILE_SITE_KEY || "",
    },
  };
};
