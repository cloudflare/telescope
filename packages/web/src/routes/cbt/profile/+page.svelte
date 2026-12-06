<script lang="ts">
  import ProfilePage from '../../../../(app)/product/account/ProfilePage.svelte';
  import type { PageProps } from './$types';
  import AnalyticsProfilePreferences from '../../../lib/shared/AnalyticsProfilePreferences.svelte';
  let { data, form }: PageProps = $props();
</script>

<h1>Profile</h1>
<div class="profile-settings">
  <ProfilePage {data} {form} settingsHref="/cbt/profile" avatarHref="/cbt/profile/avatar"
    organizationAction="/cbt/profile?/selectOrganization" pageTitle="Profile — Cross Browser Test (CBT) — Corridora"/>
  <AnalyticsProfilePreferences/>
</div>

<style>
  h1 {margin:0 0 var(--space-6);font-family:var(--font-display);font-size:var(--font-size-page-title);line-height:var(--line-height-title);font-weight:var(--display-weight);}
  .profile-settings {display:grid;gap:var(--layout-gap,20px);}
</style>
