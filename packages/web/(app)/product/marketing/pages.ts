// Destinations surfaced by the public CBT navigation.
import { routes } from './site7-copy.ts';

export type MarketingPageKey =
  | 'home' | 'product' | 'freebin' | 'telescope' | 'productFeature' | 'pricing' | 'docs' | 'docsArticle'
  | 'about' | 'blog' | 'blogPost' | 'signup' | 'verified' | 'walkthrough'
  | 'telescopeDocs' | 'telescopePlans' | 'telescopeFeatures';

export interface MarketingPage {
  /** Route pattern; `[param]` matches one segment, `[...rest]` one or more. */
  href: string;
  /** False keeps the page out of navigation and redirects its URL to the homepage. */
  enabled: boolean;
  /** False keeps an enabled page out of public navigation and homepage links. */
  linked?: boolean;
  /**
   * Where links to this page point while it is disabled (a live page, the demo, or an in-page anchor).
   * null hides the link (the surrounding copy stays).
   */
  fallback: string | null;
}

export const marketingPages: Record<MarketingPageKey, MarketingPage> = {
  home: { href: routes.home, enabled: true, fallback: null },
  product: { href: routes.product, enabled: false, fallback: routes.demo },
  freebin: { href: routes.freebinProduct, enabled: true, fallback: null },
  telescope: { href: routes.telescopeProduct, enabled: true, fallback: null },
  productFeature: { href: '/product/[slug]', enabled: false, fallback: routes.demo },
  pricing: { href: routes.pricing, enabled: false, fallback: null },
  docs: { href: routes.docs, enabled: true, fallback: null },
  docsArticle: { href: '/docs/[...path]', enabled: true, fallback: null },
  telescopeDocs: { href: '/cbt/docs', enabled: true, fallback: null },
  telescopePlans: { href: '/cbt/plans', enabled: true, fallback: null },
  telescopeFeatures: { href: '/cbt/features', enabled: true, fallback: null },
  about: { href: routes.about, enabled: false, fallback: null },
  blog: { href: routes.blog, enabled: true, fallback: null },
  blogPost: { href: routes.blogPost, enabled: true, linked: false, fallback: null },
  signup: { href: routes.signup, enabled: false, fallback: routes.accountSignup },
  verified: { href: routes.verified, enabled: true, fallback: null },
  walkthrough: { href: routes.walkthrough, enabled: false, fallback: '#workflow' },
};

/** Per-link fallbacks that are more specific than the page's own (used only while that page is disabled). */
const linkFallbacks: Record<string, string | null> = {
  [routes.threads]: routes.demoThreads,
  [routes.threadsGuide]: routes.demoThreads,
  [routes.quickStart]: '#opentelemetry',
};

const cleanPath = (path: string) => path.replace(/\/+$/, '') || '/';

export function matchMarketingPage(pathname: string): MarketingPage | undefined {
  const actual = cleanPath(pathname).split('/');
  const pages = Object.values(marketingPages);
  return pages.find(page => page.href === actual.join('/')) ?? pages.find(page => {
    const expected = page.href.split('/');
    const rest = /^\[\.\.\.\w+\]$/.test(expected.at(-1) ?? '');
    if (rest ? actual.length < expected.length : actual.length !== expected.length) return false;
    return expected.every((part, index) => /^\[(\.\.\.)?\w+\]$/.test(part) ? !!actual[index] : part === actual[index]);
  });
}

/** True for visible live marketing pages, external destinations, and anchors. */
export function isLiveHref(href: string): boolean {
  // Keep Corridora demo actions and page fallbacks out of public marketing links.
  const path = cleanPath(href.split(/[?#]/)[0]);
  if ([routes.demo, routes.demoThreads].some(target => path === cleanPath(target) || path.startsWith(`${cleanPath(target)}/`))) return false;
  if (!href.startsWith('/')) return true;
  const page = matchMarketingPage(href.split(/[?#]/)[0]);
  return !page || (page.enabled && page.linked !== false);
}

/** The href to render for a link: unchanged when live, else its fallback; null means hide the link. */
export function liveHref(href: string): string | null {
  if (isLiveHref(href)) return href;
  const path = href.split(/[?#]/)[0];
  const fallback = path in linkFallbacks ? linkFallbacks[path] : (matchMarketingPage(path)?.fallback ?? null);
  return fallback && isLiveHref(fallback) ? fallback : null;
}

/** Rewrites a link's href to its live target, or returns undefined to hide it. */
export const liveLink = <T extends { href: string }>(link: T): T | undefined => {
  const href = liveHref(link.href);
  return href === null ? undefined : { ...link, href };
};
