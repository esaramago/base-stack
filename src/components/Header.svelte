<script lang="ts">
  import Grid from '@/components/Grid.svelte'
  import Logo from '@/components/Logo.svelte'

  interface Props {
    showMenuButton?: boolean
    mobileOnly?: boolean
    onmenuclick?: () => void
  }

  let { showMenuButton = false, mobileOnly = false, onmenuclick }: Props = $props()
</script>

<header class={['l-container', mobileOnly ? 'mobile-only' : '']}>
  <Grid align="center" justify="space-between">
    <Logo />
    {#if showMenuButton}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <wa-button
        appearance="plain"
        aria-label="Open navigation menu"
        onclick={onmenuclick}
      >
        <wa-icon name="bars" variant="solid"></wa-icon>
      </wa-button>
    {/if}
  </Grid>
</header>

<style>
header {
  padding-block: var(--wa-space-l);
  &.mobile-only {
    @media (min-width: 1025px) {
      display: none;
    }
  }
}
</style>