<script lang="ts">
import Grid from '@/components/Grid.svelte'
import Logo from './Logo.svelte'

let { children } = $props()
</script>

<aside>
  <Grid direction="column">
    <Logo />
    {@render children?.()}
  </Grid>
</aside>


<style>
aside {
  height: 100%;
  padding: var(--wa-space-l);
  background-color: var(--wa-color-surface-lowered);
  @media (max-width: 1024px) {
    display: none;
  }
}
a {
  display: flex;
  gap: var(--wa-space-2xs);
  padding-block: var(--wa-space-xs);
  *:first-child {
    flex: 1;
  }
}
</style>
