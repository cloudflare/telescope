<script lang="ts">
  import FeatureSection from '@corridora/design-system/components/FeatureSection.svelte';
  import MarketingActions from '@corridora/design-system/components/MarketingActions.svelte';
  let { publicBase = '' }: { publicBase?: string } = $props();
  const publicHref = (path: string) => publicBase ? new URL(path, publicBase).href : path;
</script>

<FeatureSection id="api-migration" eyebrow="Moving from the WebPageTest API?"
  title="Same core metrics. Better UI and support."
  description={[
    'Move your WebPageTest automation to the Telescope API for Cross Browser Test (CBT). Keep core performance metrics and familiar testing functionality, with a clearer reporting UI and direct Corridora support.',
    'Run repeated tests, include repeat views, script a journey, request Lighthouse audits, and submit batches. Review metrics, waterfalls, filmstrips, and browser output together in CBT.',
  ]}>
  <MarketingActions label="WebPageTest API migration" actions={[
    { label: 'Migrate to the Telescope API', href: publicHref('/docs/cbt/migrate-from-webpagetest'), tone: 'primary', icon: 'arrow-right' },
    { label: 'See API examples', href: publicHref('/cbt/docs#run-a-test-with-the-api') },
    { label: 'Compare features', href: publicHref('/cbt/features#comparison') },
  ]}/>
</FeatureSection>
