# Corridora Cross Browser Test — Web UI

This package is the SvelteKit web application distributed by Corridora for
Cross Browser Test (CBT). It combines Corridora's components, account integration,
and page compositions with browser-testing and report functionality derived from
[Telescope by Cloudflare](https://github.com/cloudflare/telescope). The original
Telescope packages and repository are the work of Cloudflare and the upstream
contributors. Corridora maintains this fork and its changes; upstream attribution
is preserved in [NOTICE](NOTICE) and [LICENSE](LICENSE).

The UI uses Corridora's typography, theme tokens, forms, tables, metric cards,
and the shared HAR waterfall. Source paths and APIs that retain the Telescope
name identify the existing integration contracts.

Start development from `packages/web` with `npm run dev`, or from the repository
root with `npm run dev -w packages/web`. Open `http://127.0.0.1:5173/cbt`.
The dev host serves the same central CBT landing, location selector, and results
components as the live site from the sibling `app.corridora/src/web/dash` checkout.
It mounts this package's current managed Run Test form at
`/cbt/locations/local/run`, with normal Vite hot reload. `/cbt/run` redirects there.

Install dependencies in both applications first:

```sh
npm ci --ignore-scripts
npm ci --prefix ../app.corridora/src/web/dash
npm run dev -w packages/web
```

Set `CBT_DASHBOARD_PATH` to the dashboard directory if the checkout is elsewhere.
`npm run dev -- --port 5180` selects another local port; `--open` opens the site.
Starting it again reports the existing CBT server without launching duplicate
apps. If a different app owns the port, the command reports that conflict before
startup and gives the command for choosing another port.
Node and OpenSSL are required. Both Vite servers and the fixture API listen only
on loopback. The API uses a temporary local certificate trusted only by the dev
processes. The dev host supplies a local developer identity, empty saved history,
and sample quota. Set `CBT_DEV_HISTORY_FIXTURES=true` to populate all three Test
Results tabs with local sample rows for filter and pagination review, plus a
private report at `/cbt/results/2026_12_08_12_00_00_00000000-0000-4000-8000-000000000901?view=owner`
for reviewing the Share confirmation. Visibility changes stay in fixture memory. The report ending in `000000000902`
provides first/repeat views for reviewing retained headers, cached artifacts,
per-page Insights, journey details, and stable tab layouts. Submissions show an explicit fixture message; no browser tests
are executed or submitted to production. Stopping the command stops its child
servers and removes the temporary certificate.

`npm run dev:standalone` retains the isolated app and legacy design preview for
controller/auth integration work. Its `/preview/cbt/result` route renders one
synthetic report without a browser runner. Use production configuration with
this standalone command when working against a local controller.
Run `npm run test:dev:routes -w packages/web` to check the combined development
host in Chrome, including page navigation, assets, field help, and fixture isolation.

Build and run the production app:

```sh
npm run build:web
npm start -w packages/web
```

The production output is written to `packages/web/build/` by SvelteKit's Node adapter. Use the
server URL printed by `npm start` to open `/cbt` or `/preview`.

## Server-local deployment

A hosted deployment can point this UI at a shared account API and link to
managed runner locations. A local deployment pairs the UI with the CBT agent
controller on the same host. Pick one deployment mode and provide the required
settings at runtime.

To opt this UI into real tests, set these server-only environment values at runtime:

```sh
TELESCOPE_LOCAL_CONTROLLER_URL=http://127.0.0.1:4321
TELESCOPE_LOCAL_TOKEN=<the-controller-administrator-token>
TELESCOPE_LOCAL_BROWSER=chromium
```

The controller URL must be a loopback HTTP(S) origin. The stable token must match
the controller's protected `TELESCOPE_LOCAL_TOKEN` and is never sent to the
browser. `TELESCOPE_LOCAL_BROWSER` selects the browser installed by deployment;
the UI offers that browser. Keep `CORRIDORA_API_URL` pointed at the existing
Corridora account API. All run and result APIs require a session validated there.

With this configuration, `/cbt/run` queues a real browser on this server,
run pages poll its durable status and allow cancellation, and saved captures
open in the full report UI. The target URL and all its assets are reached from
the server. Empty or missing results remain empty; sample records are not used
in this mode. Captures stay in the controller's persistent result directory.
Automatic capture uploads, ZIP forwarding, and remote agent enrollment are
unavailable in this UI. Explicit signup history sync applies only to prior
browser-local runs and does not forward this controller's captures.
Run the controller with `UPLOAD_FORWARD_ENABLED=false` and no forwarding URL;
local jobs force `uploadUrl` to `null`. The UI proxy cannot submit upload or
forwarding operations or override output settings.

Without both controller settings, the existing design preview remains available.
The sample behavior described below applies only to that preview.

Check the local API boundary and real capture mapping with:

```sh
node --test __tests__/local-*.test.mjs
npm run build
```

## Corridora accounts

Create and verify a Corridora account to run hosted CBT tests. The browser uses
the `corridora_session` cookie. Managed API clients use an authorized Corridora
API key. History and private reports require Corridora authorization for the
owning workspace. The central site serves public reports by URL without sign-in
for tests that opt into sharing. The shared demo account serves read-only illustrative
results. Personal and Free organization workspaces receive Pro CBT run limits
through March 31, 2027, New York time. Normal Free limits apply at 12:00 a.m.
ET on April 1, 2027. Active paid organizations keep their own limits.
[Run and results guide](https://corridora.ai/docs/cbt)

Managed run setup displays daily and monthly run units remaining for the selected
workspace. Balances come from the read-only `/web/api/v1/cbt/quota` endpoint and
refresh every 30 seconds and on focus. An unavailable balance stays unknown;
the scheduler always enforces the current plan allowance when accepting work.

The shared design-system controls put Lighthouse, repeat view, and public sharing
in an **Extra** fieldset below the URL, with their descriptions available through
question-mark tooltips. Setup notes use Tooltips beside their field, fieldset, or panel labels; validation errors and live status remain visible. Advanced settings offer **#runs**, **Throttling**,
**Requests**, and **Browser** tabs. **Scripting** and **Bulk testing** are disabled
with **Coming soon** tooltips. Throttling groups CPU slowdown, Device, and Browser Network profile in an **Emulation** fieldset. The
charge panel totals repetitions, repeat views, and Lighthouse audits before
submission. It sits below the setup options with **Run test** in its header.
Advanced settings use a
collapsible subpanel; all tabs keep the Throttling tab's height, with longer
content scrolling inside the panel.

Set `CORRIDORA_API_URL` to the shared Corridora API origin (defaults to
`http://127.0.0.1:3001`). Hosted run locations send sign-in to the configured
dashboard's `/login`, which defaults to `https://app.corridora.ai/login`. The
dashboard returns the browser to the selected location with a short-lived,
single-use sign-in code. The location stores its own host-only session cookie.
`CORRIDORA_DASHBOARD_URL` also supplies the account menu destinations. The
private standalone workspace uses the local `/cbt/login` adapter for the
same Corridora account service.

### Legacy private standalone account adapters

Registration at `/cbt/signup` reuses Corridora's organization registration
form and `auth/preview-signup` API. Set `CORRIDORA_TURNSTILE_SITE_KEY` to the public
widget key configured for the shared signup service and allow the Cross Browser Test (CBT) host
in that widget. Corridora's existing signup policy, secret key, SMTP delivery,
and invite activation remain authoritative. Registration sends the existing setup
email; the user chooses a password through the shared invitation form and logs in
to return to Cross Browser Test (CBT). Registration is shown as unavailable if its public widget
key is missing.

Account links retain a safe `redirect` inside `/cbt`. A short-lived, HTTP-only
return cookie also retains that destination while following emailed account links.
The app adapts Corridora's root `/accept-invite`, `/verify`, `/reset-password`,
`/forgot-password`, and `/login` links into the Cross Browser Test (CBT) account pages.

For emailed setup and recovery to return to this UI, Corridora's mail service
`PUBLIC_DASH_URL` (or `WEB_DASH_ORIGIN`) must point to the origin serving these
account adapters. When using a shared gateway, route those root account paths to
this app along with `/cbt` and its assets. If the email origin serves the
main dashboard instead, these local adapters cannot intercept the email link;
the shared gateway must provide that routing. Use the same hostname consistently
(for example, `127.0.0.1` rather than switching to `localhost`) to share cookies.

## Design system

CBT owns its page compositions in `(app)/`. SvelteKit route adapters in
`src/routes/` supply route data and render them. The app imports components,
styles, and fonts from the installed `@corridora/design-system` library. CBT panel
headers use `var(--dashboard-blue-wash)` through the shared `--panel-header-bg` token.

The CBT home lede owns its composition in `(app)/product/marketing/CbtProduct.svelte`.
Corporate and the dashboard consume that source through `$cbt-marketing`, rather
than maintaining separate compositions. CBT also owns `CbtFeatures.svelte`,
`CbtPlans.svelte`, comparison data, and public plan metadata in that directory.
Corporate imports those components for its CBT routes. Edit product details in
CBT first; corporate supplies only its routing and host links. The waterfall image is imported from
`(app)/product/marketing/request-waterfall.png` and bundled by each host. It shows the
shared waterfall renderer populated with an actual Chromium 149 page load of
`https://app.corridora.ai/cbt` captured December 8, 2026. The image shows the first
requests from that 55-request capture; it is not a performance benchmark.

## Local preview pages and sample behavior

- `/cbt`: home and recent captures.
- `/cbt/run`: test setup and recent runs.
- `/cbt/agents`: agent capabilities and sample enrollment controls.
- `/cbt/results`: searchable results with list/grid layouts.
- `/cbt/results/sample-storefront-chrome`: sample performance report with
  Summary, All Metrics, Waterfall, Filmstrip & Video, Resources, Bottlenecks,
  Console, and Configuration tabs.
- `/cbt/upload`: ZIP selection and an explicit sample import preview.
- `/cbt/forwarding`: delivery states, controls, and attempt history.
- `/cbt/runs/sample-run-queued`: explicit sample capture progression.

The interface uses illustrative results and local interactions. It does not
connect to a Cross Browser Test (CBT) controller, execute real performance tests, enroll real
agents, read selected ZIP contents, or transmit uploaded files. Downloads contain
sample artifacts. The report components also accept the original captured artifact formats; recordings and filmstrips render when those artifacts are supplied.

Report tabs and result filters use URL state. The list/grid preference is saved
in browser storage; the current sample records reset on reload or with **Reset
Cross Browser Test (CBT) data**. Example empty and unavailable states use `_state=empty` and
`_state=error` on Cross Browser Test (CBT) subpages.

Run Test begins with Test setup and omits the separate page heading.

Run count breakdown shows the calculated total runs in its header and is the
last subpanel inside Test setup and starts collapsed; invalid
charge settings expand it to show the error. Run test spans the width of the Extra
fieldset directly beneath it. Extra spans Test setup, with its checkboxes arranged
inline and wrapping as needed on narrow screens. Label help icons appear as superscripts.

Advanced settings uses the shared collapsible SubPanel component, starts
collapsed, and opens the appropriate tab when form validation finds an invalid
field. Expanded tab content retains the Throttling height.

The Runs tab groups Number of runs and Enable debug logging under General,
and Timeout and Filmstrip frame rate under Timing.

The Requests tab groups HTTP auth, headers, cookies, and host overrides under
Request; blocked domains and URL substrings under Blocks; and response delays
and their delivery method under Delays.

All Advanced settings fieldsets stack vertically, including General/Timing,
Viewport/Emulation, and Request/Blocks/Delays. The expanded tabs retain the shared
height set by Throttling.

Results lists start with a Filters panel and omit the separate page heading.
The central Completed tab retains List/Grid views with a saved browser preference;
Failed and Pending remain lists. Both Completed layouts use the same 25-row page.

## Result report components

The report implementation lives in `(app)/product/telescope`. Each host
provides its own shell, authenticated result data, history destination, and
optional trace link.

The eight report tabs mirror the diagnostic components from Telescope by Cloudflare while using
Corridora styles. `(app)/product/telescope/report` contains the shared artifact contract,
loader, timing diagram, resource inspection, distributions, console, media player,
and configuration view. The HAR waterfall remains the shared design-system
component, including request filters, connection phases, milestones, columns, and
request/header details.

The report includes the two-track Navigation Timing diagram with selectable
legends and timestamp highlighting; server timing, user marks and measures; paint,
LCP candidates and layout-shift attribution; resource type/status/domain/protocol
filters and timing details; largest/longest/blocking requests and four
distributions; combined console severity filters; and scoped/full-session media
and downloads. Captured configuration hides credential fields, shows header and
argument counts, and redacts sensitive command arguments before display or copy.

The public `/preview/cbt/result` example offers Page load, Scripted journey,
and Missing artifacts variants. Journey step selection uses `?step=` and retains
the selected tab. Interaction steps show interval diagnostics rather than document
Core Web Vital ratings. Filmstrip artwork in the sample is clearly illustrative;
no video is manufactured when a recording is unavailable. Tab controls also
accept the `all-metrics`, `filmstrip-video`, and `config` query aliases from Telescope by Cloudflare.

A result can provide `artifacts: ReportArtifacts` with original `metrics.json`,
`resources.json`, `console.json`, `config.json`, HAR, and media URLs. `scenario`
and the `steps` map select one step's own capture. Alternatively, an
`artifactSource` supplies `baseUrl`, the trusted manifest's `files` list, and
optional `zipUrl`/`ratingUrl`. The browser loader requests only allowlisted files
under that base, derives root filmstrip times from the captured frame rate, and
uses explicit step media timestamps/alignment for journeys. The metadata/artifact
service must supply this manifest and authorize its own artifact endpoints; this
change does not create a result-storage backend or change Corridora's account
checks. Missing or unreadable artifacts remain unavailable rather than being
replaced with generated measurements.

When `ratingEnabled` is set, only an explicit safe rating permits report content.
Pending and unsafe results are gated during server rendering as well as in the
browser. A configured rating endpoint is polled with a bounded timeout. The
central API checks workspace access for account reports and current visibility
for public report and artifact reads.

### Legacy standalone browser history

The private standalone preview keeps illustrative captures and their inline
diagnostics in local storage. Once signed in on that standalone origin, account
results appear first and browser-only records follow. Locally saved reports are
labelled **Browser only**.

When previous runs exist, signup requires a **Yes, sync** or **No, keep them in
this browser** choice. The choice snapshots the selected run IDs and signup
email. A Yes is armed only after the matching emailed invitation is accepted;
the upload runs after login verifies the same account. A No keeps the records
locally.
The client rechecks persisted consent and the authenticated account for each
request, retains post-consent/new-tab runs, and clears only IDs acknowledged by a
verified import. Failures keep unsynced data and expose a retry action.

`/cbt/library-api` forwards fixed authenticated library paths, including
explicit history import, to Corridora's owner-scoped Cross Browser Test (CBT) API. Imports use
inline diagnostics only; external artifact URLs, browser-asserted ownership,
private host/runtime/configuration and trace assertions are excluded. Uploads
use the private R2 store under `<test_id>/<file>` after Corridora verifies the
user. The server verifies idempotent writes before the browser removes local
copies. The server-local controller requires login and retains its captures on
the execution host.

The generated Cross Browser Test (CBT) UI environment sets `BODY_SIZE_LIMIT=4M`, matching the
bounded history import request size. Custom adapter-node deployments should use
that value too. `npm run test:history:routes` checks the built app with an isolated
account/library fixture and Playwright, including persistence, Keep, matching
signup, account mismatch, partial failures and retry. No live service is used.

## Privacy and telemetry

Browser analytics uses the shared Freebin-style consent form. Privacy preferences
and revocation are available from Profile; managed locations link to the central
Profile, which links back to each location's preferences. Choices stay on
this origin and expire after 180 days. Client
navigation timings require the same current grant at observation and dispatch;
withdrawal aborts pending relay requests. A late grant never backfills the
document's earlier navigation. The relay also requires the explicit analytics
consent header. Server request telemetry and requested result/history operations
use their existing configuration and authorization.

An installed RUM controller must support `consentVersion >= 2`; the shared adapter
passes a live choice guard and expiry deadline to enforce validity at export.

## Shared managed configuration

The managed form composes design-system `TelescopeCaptureControls`,
`TelescopeAdvancedSettings`, script editor, CPU and quota controls. Requests and
Browser tabs supplement runs, throttling, scripting and bulk. Device profiles
come from bounded loopback health metadata; no controller token
or host details reach the browser. Private settings stay in component memory,
then the authenticated central queue, without browser-local persistence.

[Configuration reference](https://corridora.ai/docs/cbt/run-configuration)

## Run-location deployment archive

Build a location-specific bundle from the repository root. Supply the same
mount path to the gateway and runtime. Use operator-provided controller
settings and the gateway credential at runtime.

```sh
TELESCOPE_LOCAL_UI_BASE=/cbt/locations/example \
  npm run pack:run-location -w packages/web -- /absolute/path/ui.tar.gz
```

The archive contains the built UI, a production dependency manifest and lockfile,
and `Dockerfile.run-location` at its root. Build the container from the unpacked
archive with the pinned dependencies available in the registry. Pass the
location gateway credential at runtime through deployment configuration.

Before publication, Docker BuildKit can seed its npm cache with the two local
candidate archives. Their contents must match the integrity recorded in the
release lockfile. Run this from the unpacked release directory.

```sh
docker build -f Dockerfile.run-location -t cbt-run-location:local \
  --secret id=cbt-design-system,src=/absolute/path/corridora-design-system-0.1.0.tgz \
  --secret id=cbt-waterfall,src=/absolute/path/corridora-waterfall-0.1.1.tgz .
```
