type ComparisonCell = { checked: boolean; label: string };
type ComparisonRow = { label: string; values: [ComparisonCell, ComparisonCell] };

export const agentComparison = [
  {
    label: 'Choose a test location and browser',
    values: [
      { checked: true, label: 'Sign in to a Corridora account, select a location, then choose the test URL and browser.' },
      { checked: true, label: 'Choose a location, browser or device, and test options.' },
    ],
  },
  {
    label: 'Multiple hosted test locations',
    values: [
      { checked: true, label: 'Choose from two hosted locations. The selector shows availability and installed browsers.' },
      { checked: true, label: 'Global locations. Devices and browsers vary by location and plan.' },
    ],
  },
  {
    label: 'Multiple browser engines',
    values: [
      { checked: true, label: 'The CLI supports Chrome channels, Edge, Firefox, and Playwright WebKit. Browser availability for a hosted run depends on the selected location.' },
      { checked: true, label: 'Desktop and mobile browsers. Diagnostics vary by browser.' },
    ],
  },
  {
    label: 'Custom viewport and mobile profiles',
    values: [
      { checked: true, label: 'Managed UI/API controls for named device emulation and independent viewport overrides; available profiles come from the selected agent.' },
      { checked: true, label: 'Desktop dimensions, mobile profiles, and real devices at some locations.' },
    ],
  },
  {
    label: 'Repeated runs and repeat views',
    values: [
      { checked: true, label: 'Run the same test up to 10 times at a managed location. Each run can replay the journey in its original browser context.' },
      { checked: true, label: 'Multiple runs with first and repeat views.' },
    ],
  },
  {
    label: 'Automatic median summaries',
    values: [
      { checked: false, label: 'Reports each run separately.' },
      { checked: true, label: 'Selects a representative median run and calculates summary statistics.' },
    ],
  },
  {
    label: 'Multi-step scripted journeys',
    values: [
      { checked: true, label: 'Managed tests support up to 10 navigation, click, and wait steps. Trusted local scripts support named steps and per-step artifacts.' },
      { checked: true, label: 'Hosted scripts with navigation and interactions. Limits vary by plan.' },
    ],
  },
  {
    label: 'Custom headers and request blocking',
    values: [
      { checked: true, label: 'Managed UI/API controls for headers, cookies, basic authentication, blocking, delays, supported flags/preferences, host rules and User-Agent overrides.' },
      { checked: true, label: 'Headers, user-agent overrides, blocking, and host rules where supported.' },
    ],
  },
  {
    label: 'Network and CPU throttling',
    values: [
      { checked: true, label: 'Managed Chromium network profiles and CPU emulation. Native CLI host shaping remains separate; custom gateway shaping is postponed.' },
      { checked: true, label: 'Agent traffic shaping, plus Chromium DevTools shaping and CPU throttling.' },
    ],
  },
  {
    label: 'Check run status and request cancellation',
    values: [
      { checked: true, label: 'Hosted progress and cancellation controls.' },
      { checked: true, label: 'Hosted progress and API cancellation.' },
    ],
  },
  {
    label: 'API-key test submission',
    values: [
      { checked: true, label: 'A Corridora account is required. Browser and API submissions share the selected workspace’s run allowance.' },
      { checked: true, label: 'Available on eligible hosted plans.' },
    ],
  },
  {
    label: 'Bulk URL submissions',
    values: [
      { checked: true, label: 'Up to 20 total runs per batch. Shared settings for multiple URLs in the UI or independent API configurations, with progress and cancellation.' },
      { checked: true, label: 'Scheduled and bulk tests on eligible plans.' },
    ],
  },
  {
    label: 'Run locally or self-host',
    values: [
      { checked: true, label: 'The open-source CLI supports local captures. Hosted CBT schedules only Corridora-managed agents; customer enrollment is postponed.' },
      { checked: true, label: 'Command-line agent or a self-hosted WebPageTest instance.' },
    ],
  },
] satisfies ComparisonRow[];

export const resultComparison = [
  {
    label: 'Custom metrics',
    values: [
      { checked: true, label: 'Guided User Timing/page values and bounded browser JavaScript, with private per-step/view artifacts and scalar summaries. WPT data objects remain planned.' },
      { checked: true, label: 'Named JavaScript custom metrics and WPT captured-data objects.' },
    ],
  },
  {
    label: 'Core Web Vitals and loading metrics',
    values: [
      { checked: true, label: 'LCP, CLS, FCP, TTFB, and other recorded timings.' },
      { checked: true, label: 'Core Web Vitals, Start Render, Speed Index, and Total Blocking Time.' },
    ],
  },
  {
    label: 'Request waterfall and request details',
    values: [
      { checked: true, label: 'Interactive HAR waterfall with timings and captured headers.' },
      { checked: true, label: 'Waterfall, request details, and optional response bodies.' },
    ],
  },
  {
    label: 'Request count and size by file type',
    values: [
      { checked: true, label: 'Request count, transfer size, and decoded size charts.' },
      { checked: true, label: 'Counts and transferred and uncompressed bytes by MIME type. Also breaks down by domain.' },
    ],
  },
  {
    label: 'Bottleneck analysis',
    values: [
      { checked: true, label: 'Slow requests, large resources, and render-blocking resources.' },
      { checked: true, label: 'Asset checks, Lighthouse opportunities, and guided experiments when available.' },
    ],
  },
  {
    label: 'Screenshots, filmstrips, and video',
    values: [
      { checked: true, label: 'Screenshot, timestamped filmstrip, and video when recorded.' },
      { checked: true, label: 'Screenshots, run-to-run filmstrips, and optional video.' },
    ],
  },
  {
    label: 'Browser console and diagnostics',
    values: [
      { checked: true, label: 'Console severity filters and captured browser and server timings.' },
      { checked: true, label: 'Console, JavaScript activity, and optional Chromium traces and network logs.' },
    ],
  },
  {
    label: 'Measured steps in scripted reports',
    values: [
      { checked: true, label: 'Step metrics, waterfalls, and media when captured.' },
      { checked: true, label: 'Individual and combined step results.' },
    ],
  },
  {
    label: 'Lighthouse audits',
    values: [
      { checked: true, label: 'Optional separate Chromium desktop audit of the starting page, with scores and selected remediation. One additional run unit per configuration.' },
      { checked: true, label: 'Optional Chrome audit with scores and findings. Also supports Lighthouse-only tests.' },
    ],
  },
  {
    label: 'Automated accessibility report',
    values: [
      { checked: true, label: 'Lighthouse accessibility score and selected remediation in Insights. Detailed element and manual-review workflows remain planned.' },
      { checked: true, label: 'Lighthouse accessibility results. The legacy API also documents configurable axe-core checks.' },
    ],
  },
  {
    label: 'Chrome UX Report (CrUX) field data',
    values: [
      { checked: false, label: 'Planned. Chrome field metrics for eligible pages and origins.' },
      { checked: true, label: 'Shows Chrome field metrics where CrUX coverage is available.' },
    ],
  },
  {
    label: 'Cloudflare BEACON benchmarks',
    values: [
      { checked: false, label: 'Planned. LCP, INP, and CLS benchmarks from the public dataset by browser engine and device class.' },
      { checked: false, label: 'No documented integration with the public Cloudflare BEACON dataset.' },
    ],
  },
  {
    label: 'Technology detection',
    values: [
      { checked: false, label: 'Planned. Use HTTP Archive’s Wappalyzer fork to identify technologies from captured evidence.' },
      { checked: true, label: 'The legacy API and agent document Wappalyzer technology detection.' },
    ],
  },
  {
    label: 'Estimated carbon emissions per page view',
    values: [
      { checked: true, label: 'SWD v4 estimate from complete observed transfers, with model version, coverage, and unavailable states.' },
      { checked: true, label: 'Carbon Control reports page weight and estimated emissions per visit.' },
    ],
  },
  {
    label: 'Report location and test settings',
    values: [
      { checked: true, label: 'Location and browser details. Sensitive runtime settings require an owning system administrator.' },
      { checked: true, label: 'Recorded browser or device, connection, location, and test settings.' },
    ],
  },
  {
    label: 'Private account history and reports',
    values: [
      { checked: true, label: 'Verified results in private R2 storage. New hosted captures stay on the runner pending automatic publication.' },
      { checked: true, label: 'Private testing and retention vary by hosted plan.' },
    ],
  },
  {
    label: 'Export result data and artifacts',
    values: [
      { checked: true, label: 'CLI HTML and ZIP. Saved artifacts and original ZIPs require authorization.' },
      { checked: true, label: 'JSON, XML, CSV, and HAR when captured.' },
    ],
  },
  {
    label: 'Side-by-side comparison in the web UI',
    values: [
      { checked: true, label: 'Compare two saved runs with matching metric definitions, diagnostics and custom metric values. Synchronized media and statistics remain planned.' },
      { checked: true, label: 'Compare hosted results and filmstrips across runs.' },
    ],
  },
  {
    label: 'Inspect an associated Corridora application trace',
    values: [
      { checked: true, label: 'An in-report overlay for explicitly associated organization traces, with independent telemetry permissions. Personal/unscoped associations remain unavailable.' },
      { checked: false, label: 'Captured browser traces are available separately.' },
    ],
  },
] satisfies ComparisonRow[];
