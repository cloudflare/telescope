<script lang="ts">
  import TelescopeBrand from '../../../src/lib/host/TelescopeBrand.svelte';
  import MarketingFooter from '@corridora/design-system/components/MarketingFooter.svelte';
  import { TELESCOPE_DEMO_HREF } from '../../../src/lib/host/telescope-demo.ts';
  import { common, footer, productFeatures, routes } from './site7-copy.ts';
  import { isLiveHref, liveLink } from './pages.ts';

  let { publicBase = '', productBrand = false }: { publicBase?: string; productBrand?: boolean } = $props();

  // CBT is served by the dashboard and location hosts. Corporate links must
  // continue to reach the public site from each of those origins.
  function hrefFor(href: string): string {
    if (!publicBase || !href.startsWith('/')) return href;
    const path = href === routes.home ? '/' : href.replace(/^\/news(?=\/|$)/, '/blog');
    return new URL(path, publicBase).href;
  }

  const demoLinks = [
    { label: 'Demo - CBT', href: TELESCOPE_DEMO_HREF },
    { label: 'Demo - Freebin', href: 'https://freebin.org/demo' },
  ];
  const columns = $derived([
    { heading: 'Products', links: [
      { label: common.overviewLinkLabel, href: routes.product },
      ...productFeatures.map(feature => ({ label: feature.title, href: `/product/${feature.slug}` })),
      { label: 'Freebin', href: routes.freebinProduct },
      { label: 'Cross Browser Test (CBT)', href: routes.telescopeProduct },
      ...demoLinks,
    ] },
    { heading: common.footerCompanyHeading, links: [
      { label: common.pageLabels.about, href: routes.about },
      { label: common.pageLabels.blog, href: routes.blog },
    ] },
  ].map(column => ({ ...column, links: column.links.filter(link => isLiveHref(link.href))
    .map(link => ({ ...link, href: hrefFor(link.href) })) })).filter(column => column.links.length > 0));
  const bottomLink = $derived.by(() => {
    const link = liveLink({ label: footer.signupLinkLabel, href: routes.signup });
    return link ? { ...link, href: hrefFor(link.href) } : undefined;
  });
</script>

<MarketingFooter brandName={productBrand ? 'CBT by Corridora' : common.brandName} homeHref={productBrand ? routes.telescopeApp : hrefFor(routes.home)} taglineLines={productBrand ? [] : footer.taglineLines} {columns}
  copyright={common.copyright.replace('{year}', String(new Date().getFullYear()))}
  bottomTagline={productBrand ? '' : footer.bottomTagline} {bottomLink}
  brand={productBrand ? productLogo : undefined} />

{#snippet productLogo()}<TelescopeBrand />{/snippet}
