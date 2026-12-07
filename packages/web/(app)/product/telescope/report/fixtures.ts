import type { Har } from '@corridora/waterfall';
import { browserKey, resourcesFor } from '../model.ts';
import type { TelescopeResult } from '../model.ts';
import type { ConfigJson, ConsoleMessage, MetricsJson, NavigationTiming, ReportArtifacts, ResourceTiming, ScenarioStep } from './types.ts';

/** Rich, explicitly illustrative artifacts used only by the local sample workspace. */
export function sampleReportArtifacts(result: TelescopeResult, journey = false): ReportArtifacts {
  const scale = result.metrics.load / 2480;
  const time = (value: number) => Math.round(value * scale);
  const viewport = result.viewport.split('×').map(part => Number(part.trim()));
  const navigation: NavigationTiming = {
    name: result.url, entryType: 'navigation', startTime: 0, duration: result.metrics.load,
    navigationStart: 0, unloadEventStart: 0, unloadEventEnd: 0, redirectStart: 0, redirectEnd: 0,
    fetchStart: 0, domainLookupStart: time(12), domainLookupEnd: time(32),
    connectStart: time(32), secureConnectionStart: time(45), connectEnd: time(84),
    requestStart: time(84), responseStart: result.metrics.ttfb, responseEnd: result.metrics.ttfb + 56,
    domInteractive: time(780), domContentLoadedEventStart: result.metrics.fcp + time(400),
    domContentLoadedEventEnd: result.metrics.fcp + time(418), domComplete: result.metrics.load - time(12),
    loadEventStart: result.metrics.load - time(8), loadEventEnd: result.metrics.load,
    transferSize: 18400, encodedBodySize: 17860, decodedBodySize: 58200,
    nextHopProtocol: 'h2', responseStatus: 200, type: 'navigate', redirectCount: 0,
    serverTiming: [{ name: 'cache', duration: 4, description: 'Example cache lookup' },
      { name: 'database', duration: 38, description: 'Example product query' },
      { name: 'render', duration: 72, description: 'Example server render' }],
  };
  const metrics: MetricsJson = {
    navigationTiming: navigation,
    paintTiming: [{ name: 'first-paint', entryType: 'paint', startTime: Math.max(0, result.metrics.fcp - time(100)), duration: 0 },
      { name: 'first-contentful-paint', entryType: 'paint', startTime: result.metrics.fcp, duration: 0 }],
    largestContentfulPaint: [
      { startTime: result.metrics.fcp, size: 18400, renderTime: result.metrics.fcp, element: { nodeName: 'H1', outerHTML: '<h1>A little less. A little better.</h1>' } },
      { startTime: result.metrics.lcp, size: 178600, renderTime: result.metrics.lcp, loadTime: time(1558),
        url: new URL('/assets/collection.webp', result.url).href,
        element: { nodeName: 'IMG', src: new URL('/assets/collection.webp', result.url).href, boundingRect: { x: 810, y: 176, width: 582, height: 454, top: 176, right: 1392, bottom: 630, left: 810 } } },
    ],
    layoutShifts: [{ startTime: time(1080), value: result.metrics.cls * 0.625, hadRecentInput: false },
      { startTime: time(1520), value: result.metrics.cls * 0.375, hadRecentInput: false },
      { startTime: time(2120), value: 0.11, hadRecentInput: true, lastInputTime: time(2080) }],
    userTiming: [
      { name: 'app:bootstrap', entryType: 'mark', startTime: time(268), duration: 0 },
      { name: 'app:hydrated', entryType: 'mark', startTime: time(1108), duration: 0 },
      { name: 'app:products-ready', entryType: 'mark', startTime: time(1800), duration: 0 },
      { name: 'app:hydration', entryType: 'measure', startTime: time(268), duration: time(840) },
      { name: 'app:render-products', entryType: 'measure', startTime: time(1450), duration: time(350) },
    ],
  };
  const resources: ResourceTiming[] = resourcesFor(result).filter(resource => resource.type !== 'Document').map((resource, index) => ({
    name: resource.url, entryType: 'resource', startTime: resource.start, duration: resource.duration,
    initiatorType: resource.type === 'Stylesheet' || resource.type === 'Font' ? 'link' : resource.type === 'Image' ? 'img' : resource.type === 'Fetch' ? 'fetch' : 'script',
    nextHopProtocol: index === 7 ? 'h3' : resource.protocol,
    renderBlockingStatus: resource.blocking ? 'blocking' : 'non-blocking',
    fetchStart: resource.start, domainLookupStart: resource.start, domainLookupEnd: resource.start,
    connectStart: resource.start, secureConnectionStart: 0, connectEnd: resource.start,
    requestStart: resource.start + 1, responseStart: resource.start + Math.round(resource.duration * 0.6),
    responseEnd: resource.start + resource.duration,
    transferSize: resource.transfer, encodedBodySize: Math.max(0, resource.transfer - 320), decodedBodySize: resource.decoded,
    responseStatus: index === 8 ? 304 : resource.status,
    serverTiming: index === 6 ? [{ name: 'api', duration: time(94), description: 'Example products response' }] : [],
  }));
  const config: ConfigJson = {
    url: result.url, date: result.capturedAt,
    options: { ...result.advanced, url: result.url, browser: browserKey(result.browser), width: viewport[0] || 1440, height: viewport[1] || 900,
      timeout: result.timeout * 1000, frameRate: 2 / scale, connectionType: result.network === 'Unthrottled' ? false : result.network,
      cpuThrottle: 1, disableJS: false, delayUsing: 'networkidle', delay: { afterLoad: 0 },
      headers: { 'X-Example-Capture': 'design-preview' }, args: ['--disable-extensions'],
      command: ['npx', '@corridora/cross-browser-test.agent', '--url', result.url, '--browser', browserKey(result.browser), '--zip', '--frameRate', String(2 / scale)] },
    browserConfig: { engine: ['Safari', 'webkit'].includes(result.browser) ? 'webkit' : result.browser === 'Firefox' ? 'firefox' : 'chromium',
      channel: result.browser === 'Firefox' || result.browser === 'Safari' ? undefined : browserKey(result.browser),
      headless: true, viewport: { width: viewport[0] || 1440, height: viewport[1] || 900 },
      recordHar: { path: 'pageload.har' }, recordVideo: { dir: '.', size: { width: viewport[0] || 1440, height: viewport[1] || 900 } },
      javaScriptEnabled: true, args: ['--disable-extensions'] },
  };
  const consoleMessages: ConsoleMessage[] = [
    { type: 'log', text: 'Storefront initialized', location: { url: new URL('/assets/storefront.js', result.url).href, lineNumber: 17, columnNumber: 4 } },
    { type: 'warning', text: 'The hero image is missing an explicit fetch priority.', location: { url: new URL('/assets/storefront.js', result.url).href, lineNumber: 41, columnNumber: 2 } },
    { type: 'info', text: 'Product collection rendered', location: { url: new URL('/assets/storefront.js', result.url).href, lineNumber: 85, columnNumber: 2 } },
    { type: 'debug', text: 'Example cache state: {"products": 12, "fresh": true}', location: { url: new URL('/assets/storefront.js', result.url).href, lineNumber: 92, columnNumber: 0 } },
    { type: 'error', text: 'Example optional recommendation request failed.\nThe storefront continued with its cached collection.', location: { url: new URL('/assets/storefront.js', result.url).href, lineNumber: 118, columnNumber: 8 } },
    { type: 'trace', text: 'Example lifecycle trace', location: { url: '', lineNumber: 0, columnNumber: 0 } },
  ];
  const har = sampleHar(result, resources, navigation);
  const root: ReportArtifacts = { metrics, har, resources, console: consoleMessages, config, screenshot: result.screenshot,
    frames: result.screenshot ? [0, 500, 1000, 1500, 2000].map((ms, index) => ({ filename: `filmstrip/frame-${index + 1}.svg`, src: `/cbt/filmstrip/frame-${index + 1}.svg`, num: index + 1, ms: time(ms) })) : [],
    video: null };
  if (!journey) return root;
  const navigationStep: ScenarioStep = { id: 'storefront', order: 0, name: 'Open storefront', kind: 'navigation', status: 'passed',
    artifactBase: 'steps/storefront', metricScope: 'navigation', startingUrl: result.url, endingUrl: result.url,
    startOffsetMs: 0, durationMs: result.metrics.load, media: { status: 'available', frameRate: 2 / scale,
      frames: (root.frames ?? []).map(frame => ({ path: `steps/storefront/${frame.filename}`, ms: frame.ms })),
      alignment: { method: 'color-calibration', uncertaintyMs: 42, videoStartMs: 200 } } };
  const interactionStep: ScenarioStep = { id: 'add-to-bag', order: 1, name: 'Add a product to the bag', kind: 'interaction', status: 'passed',
    artifactBase: 'steps/add-to-bag', metricScope: 'interval', startingUrl: result.url, endingUrl: result.url,
    startOffsetMs: result.metrics.load + 250, durationMs: 1350,
    media: { status: 'unavailable', reason: 'This illustrative action has no aligned recording.' } };
  const actionResources: ResourceTiming[] = [{ ...resources[6], name: new URL('/api/cart', result.url).href, startTime: 20, fetchStart: 20,
    requestStart: 24, responseStart: 162, responseEnd: 220, duration: 200, transferSize: 1280, decodedBodySize: 3460 }];
  const interaction: ReportArtifacts = { resources: actionResources,
    metrics: { userTiming: [{ name: 'cart:click', entryType: 'mark', startTime: 0, duration: 0 }, { name: 'cart:confirmed', entryType: 'measure', startTime: 0, duration: 1350 }],
      layoutShifts: [{ startTime: 360, value: 0.018, hadRecentInput: true }] },
    har: sampleHar(result, actionResources), console: [{ type: 'log', text: 'Example product added to the bag', location: { url: new URL('/assets/storefront.js', result.url).href, lineNumber: 148, columnNumber: 4 } }],
    screenshot: result.screenshot };
  return { ...root, scenario: { schemaVersion: 1, name: 'Storefront shopping journey', status: 'passed', startedAt: result.capturedAt,
    durationMs: result.metrics.load + 1600, steps: [navigationStep, interactionStep] },
    steps: { storefront: { ...root, scenario: undefined }, 'add-to-bag': interaction } };
}

function sampleHar(result: TelescopeResult, resources: ResourceTiming[], navigation?: NavigationTiming): Har {
  const entries = [...(navigation ? [{ ...navigation, initiatorType: 'navigation' }] : []), ...resources];
  return { log: { version: '1.2', creator: { name: 'Telescope illustrative artifacts', version: '1.0' },
    browser: { name: result.browser, version: result.browserVersion },
    pages: navigation ? [{ id: result.id, title: result.name, startedDateTime: result.capturedAt,
      pageTimings: { onContentLoad: navigation.domContentLoadedEventStart, onLoad: navigation.loadEventEnd, _lcp: result.metrics.lcp } }] : [],
    entries: entries.map(resource => ({ startedDateTime: new Date(new Date(result.capturedAt).getTime() + resource.startTime).toISOString(), time: resource.duration,
      request: { method: 'GET', url: resource.name, httpVersion: 'HTTP/2', cookies: [], headers: [{ name: 'accept', value: '*/*' }], queryString: [], headersSize: -1, bodySize: 0 },
      response: { status: resource.responseStatus ?? 200, statusText: 'OK', httpVersion: resource.nextHopProtocol === 'h3' ? 'HTTP/3' : 'HTTP/2',
        cookies: [], headers: [{ name: 'cache-control', value: 'public, max-age=3600' }], content: { size: resource.decodedBodySize ?? 0, mimeType: resource.initiatorType === 'navigation' ? 'text/html' : resource.initiatorType === 'script' ? 'application/javascript' : 'application/octet-stream' },
        redirectURL: '', headersSize: -1, bodySize: resource.encodedBodySize ?? 0, _transferSize: resource.transferSize },
      timings: { dns: Math.max(0, resource.domainLookupEnd - resource.domainLookupStart), connect: Math.max(0, resource.connectEnd - resource.connectStart),
        ssl: resource.secureConnectionStart > 0 ? Math.max(0, resource.connectEnd - resource.secureConnectionStart) : -1,
        send: 0, wait: Math.max(0, resource.responseStart - resource.requestStart), receive: Math.max(0, resource.responseEnd - resource.responseStart) },
      _resourceType: resource.initiatorType,
    })),
  } };
}
