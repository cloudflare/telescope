<script lang="ts">
  import FeatureCard from '@corridora/design-system/components/FeatureCard.svelte';
  import FeatureGrid from '@corridora/design-system/components/FeatureGrid.svelte';
  import FeatureSection from '@corridora/design-system/components/FeatureSection.svelte';
  import MarketingActions from '@corridora/design-system/components/MarketingActions.svelte';
  import MarketingHero from '@corridora/design-system/components/MarketingHero.svelte';
  import PricingTable from '@corridora/design-system/components/PricingTable.svelte';
  const TELESCOPE_DEMO_HREF = 'https://app.corridora.ai/cbt/demo';
  import summaryPreview from './results-summary.png';
  import { agentComparison, resultComparison } from './telescope-comparison.ts';
  import TelescopeApiMigration from './TelescopeApiMigration.svelte';

  const productName = 'Cross Browser Test (CBT)';
  const description = `Explore ${productName} performance reports and compare test setup, browser coverage, and reporting with WebPageTest.`;
  const actions = [
    { label: 'Read the docs', href: '/cbt/docs', tone: 'primary' as const, icon: 'arrow-right' },
    { label: 'View demo report', href: TELESCOPE_DEMO_HREF },
    { label: 'See plans', href: '/cbt/plans' },
  ];
  const reportFeatures = [
    {
      title: 'Measure the page load',
      description: 'Start with Largest Contentful Paint and Cumulative Layout Shift, then inspect navigation, paint, and server timing when those measurements were captured.',
    },
    {
      title: 'Find costly requests',
      description: 'Follow the waterfall, compare file types by request count and bytes, and inspect the longest requests, largest files, and render-blocking resources.',
    },
    {
      title: 'See what the browser saw',
      description: 'Review captured screenshots, filmstrip frames, video, and console messages. Open the associated Corridora trace when a saved result includes one.',
    },
  ];
  const columns = ['Feature', productName, 'WebPageTest'];
  const comparisonLinks = [
    { label: 'Agent comparison', href: '#agent-comparison' },
    { label: 'Result comparison', href: '#result-comparison' },
  ];
</script>

<svelte:head>
  <title>{productName} features and comparison</title>
  <meta name="description" content={description}>
</svelte:head>

<MarketingHero eyebrow={`${productName} features`} titleLines={['See what happens', 'during a page load.']}
  highlight="page load" descriptionLines={[description]} {actions}>
  {#snippet visual()}
    <figure class="summary-preview">
      <img src={summaryPreview} width="1392" height="1306"
        alt="CBT Summary report with Core Web Vitals, performance metrics, and test information alongside a screenshot."/>
      <figcaption>Summary report · illustrative test data</figcaption>
    </figure>
  {/snippet}
</MarketingHero>

<FeatureSection title="What you can see in a report">
  <FeatureGrid columns={3}>
    {#each reportFeatures as feature (feature.title)}
      <FeatureCard {...feature} />
    {/each}
  </FeatureGrid>
</FeatureSection>

<TelescopeApiMigration />

<FeatureSection id="comparison" title={`${productName} vs WebPageTest`} tone="sunken"
  description="A check indicates availability in the mode or plan described. An × marks a feature outside current documented coverage, including planned features.">
  <MarketingActions label="Comparison sections" actions={comparisonLinks} size="small" />
  <div class="comparison-matrix">
    <section id="agent-comparison" aria-labelledby="agent-comparison-heading">
      <h3 id="agent-comparison-heading">Agent comparison</h3>
      <PricingTable caption={`Test execution in ${productName} and WebPageTest`} {columns} rows={agentComparison} />
    </section>

    <section id="result-comparison" aria-labelledby="result-comparison-heading">
      <h3 id="result-comparison-heading">Result comparison</h3>
      <p>Report details depend on what each run captures. When comparing measurements, match the browser, location, viewport, connection, cache state, and metric definitions.</p>
      <PricingTable caption={`Reports and results in ${productName} and WebPageTest`} {columns} rows={resultComparison} />
    </section>
  </div>
</FeatureSection>

<style>
  .summary-preview { margin: 0; min-width: 0; }
  .summary-preview img { display: block; width: 100%; height: auto; border: var(--control-border-width) solid var(--line); border-radius: var(--radius-lg); }
  .summary-preview figcaption { margin-top: var(--space-3); color: var(--muted); font-size: var(--font-size-ui); line-height: var(--line-height-control); }
  .comparison-matrix {
    display: grid;
    gap: var(--space-10);
    margin-block-start: var(--space-8);
  }
  .comparison-matrix section {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
    scroll-margin-top: calc(var(--marketing-header-height) + var(--space-4));
  }
  h3 {
    margin: 0;
    color: var(--ink);
    font-size: var(--font-size-title);
  }
  .comparison-matrix p {
    margin: 0;
    color: var(--muted);
    font-size: var(--font-size-lead);
    line-height: var(--line-height-lead);
  }
  .comparison-matrix :global(.pricing-table :is(th, td)) {
    text-align: left;
    vertical-align: top;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .comparison-matrix :global(.pricing-table th:first-child) {
    width: 34%;
  }
</style>
