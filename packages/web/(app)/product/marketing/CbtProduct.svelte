<script lang="ts">
  import CtaBand from '@corridora/design-system/components/CtaBand.svelte';
  import EvidencePanel from '@corridora/design-system/components/EvidencePanel.svelte';
  import FeatureCard from '@corridora/design-system/components/FeatureCard.svelte';
  import FeatureGrid from '@corridora/design-system/components/FeatureGrid.svelte';
  import FeatureSection from '@corridora/design-system/components/FeatureSection.svelte';
  import MarketingActions from '@corridora/design-system/components/MarketingActions.svelte';
  import MarketingHero from '@corridora/design-system/components/MarketingHero.svelte';
  import MarketingStepList from '@corridora/design-system/components/MarketingStepList.svelte';
  import waterfallCapture from './request-waterfall.png';
  import TelescopeApiMigration from './TelescopeApiMigration.svelte';

  const cbtAppHref = 'https://app.corridora.ai/cbt';
  let { runHref = `${cbtAppHref}/locations`, publicBase = '' }: { runHref?: string; publicBase?: string } = $props();
  const publicHref = (path: string) => publicBase && path.startsWith('/')
    ? new URL(path, publicBase).href : path;

  const description = 'Inspect how a page loads in a real browser. Cross Browser Test (CBT) combines performance metrics, request waterfalls, screenshots, and console output in one report.';
  const actions = $derived([
    { label: 'Run Test', href: runHref, tone: 'primary' as const },
    { label: 'View demo report', href: `${cbtAppHref}/demo` },
    { label: 'Read the guide', href: publicHref('/cbt/docs') },
  ]);
  const capabilities = [
    { title: 'Measure the page load', description: 'Review recorded Web Vitals, navigation timing, and paint timing.' },
    { title: 'Follow every request', description: 'Use the request waterfall and resource breakdown to find long waits, large files, and recorded render-blocking resources.' },
    { title: 'See what the browser saw', description: 'Inspect screenshots, filmstrip frames, video, and console messages when they were captured.' },
  ];
  const steps = [
    { title: 'Choose your test', description: 'Open Cross Browser Test (CBT), choose a location and an available browser, then enter the URL you want to test.' },
    { title: 'Inspect the results', description: 'Read the captured metrics, waterfall, and visual artifacts together in one view.' },
    { title: 'Check your change', description: 'Compare two runs side by side. See what\'s better, worse, and the same.' },
  ];
</script>

<svelte:head>
  <title>Cross Browser Test (CBT) — Browser performance testing — Corridora</title>
  <meta name="description" content={description}>
</svelte:head>

<MarketingHero titleLines={['See how your', 'page loads.']} highlight="page loads"
  descriptionLines={[description]} {actions}
  breadcrumb={[{ label: 'Corridora', href: publicHref('/') }, { label: 'Cross Browser Test (CBT)' }]}
  foundationItems={['Real browser captures', 'Request-level detail', 'Built on Telescope by Cloudflare']}>
  {#snippet visual()}
    <EvidencePanel label="Request waterfall" tag="Real browser capture" title="Where did the time go?"
      observation="Root document request is blocking later requests.">
      <img class="waterfall-capture" src={waterfallCapture} width="1280" height="680"
        alt="Recorded Chromium request waterfall for app.corridora.ai/cbt, showing request timings and page-load milestones"/>
    </EvidencePanel>
  {/snippet}
</MarketingHero>

<FeatureSection id="reports" layout="stacked" title="Find the slowness before your users."
  description="Move from the summary to the requests, resources, and browser messages."
  footnote="Available metrics and artifacts depend on the browser and what each test records.">
  <FeatureGrid columns={3}>
    {#each capabilities as capability (capability.title)}<FeatureCard {...capability} />{/each}
  </FeatureGrid>
</FeatureSection>

<FeatureSection id="workflow" tone="sunken" title="Capture. Inspect. Test again.">
  <MarketingStepList steps={steps} layout="columns" label="Cross Browser Test (CBT) testing workflow" />
</FeatureSection>

<TelescopeApiMigration {publicBase} />

<FeatureSection id="corridora" layout="columns" eyebrow="Part of Corridora" title="Use browser tests in your investigation."
  description="Open your saved account reports in Cross Browser Test (CBT) or under Experience → Cross Browser Test (CBT) in the Corridora dashboard. Review a controlled browser capture alongside the evidence from your application.">
  <FeatureCard title="Synthetic tests and real user monitoring" description="Cross Browser Test (CBT) measures a controlled browser run. Corridora RUM measures visits from real users. Use the two views to investigate a reported symptom and check the effect of a change."
    link={{ label: 'Read the Cross Browser Test (CBT) guide', href: publicHref('/cbt/docs') }} />
</FeatureSection>

<FeatureSection id="getting-started" eyebrow="Choose your next step" title="Explore Cross Browser Test (CBT)."
  description="Create a Corridora account to run hosted tests and save reports. The location selector lists the browsers available at each location."
  footnote="Corridora browser testing uses Telescope by Cloudflare.">
  <MarketingActions label="Cross Browser Test (CBT) resources" actions={[
    { label: 'Available locations', href: runHref, tone: 'primary' },
    { label: 'Features and comparisons', href: publicHref('/cbt/features') },
    { label: 'Plans and run allowances', href: publicHref('/cbt/plans') },
  ]} />
</FeatureSection>

<CtaBand eyebrow="Cross Browser Test (CBT)" title="Take a closer look at your page." description="Open Cross Browser Test (CBT) to explore browser performance testing, or follow the guide to capture and read a report." {actions} />

<style>
  .waterfall-capture { display: block; width: 100%; height: auto; border-radius: var(--radius); }
</style>
