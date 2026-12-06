<script lang="ts">
  import Wordmark from '@corridora/design-system/components/Wordmark.svelte';
  import cbtLogo from '../contracts/assets/cbt.svg';
</script>

<span class="product-brand" role="img" aria-label="CBT by Corridora">
  <span class="product-brand-main" aria-hidden="true">
    <span class="product-brand-mark"><img src={cbtLogo} width="32" height="32" alt="" /></span>
    <span>CBT</span>
  </span>
  <span class="product-brand-byline" aria-hidden="true"><span>by</span><Wordmark /></span>
</span>

<style>
  .product-brand { display: inline-grid; justify-items: end; gap: var(--space-1); min-width: calc(var(--space-8) * 3 + var(--space-4)); color: var(--ink); }
  .product-brand-main { display: flex; align-items: center; justify-self: start; gap: var(--space-2); font-family: var(--font-display); font-size: var(--font-size-display-sm); font-weight: var(--display-weight); letter-spacing: var(--display-track); line-height: 1; }
  .product-brand-mark { display: grid; place-items: center; width: var(--space-8); height: var(--space-8); border-radius: var(--radius); background: var(--signal); }
  .product-brand-mark img { display: block; width: var(--space-8); height: var(--space-8); }
  .product-brand-byline { display: inline-flex; align-items: center; gap: var(--space-1); color: var(--muted); font-family: var(--font-sans); font-size: var(--font-size-meta); font-weight: var(--font-weight-normal); line-height: 1; }
  .product-brand-byline :global(.wordmark) { display: block; width: calc(var(--space-6) * 3); height: auto; }
</style>
