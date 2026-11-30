<script lang="ts">
  import { page } from '$app/state'
  import type { Snippet } from 'svelte'
  import ConfirmDialog from '@/components/ConfirmDialog.svelte'
  import Grid from '@/components/Grid.svelte'
  import Logo from './Logo.svelte'
  import type { NavItem } from '@/types/navigation'

  interface Props {
    items?: NavItem[]
    children?: Snippet
  }

  let { items = [], children }: Props = $props()
  let confirmLogout = $state(false)

  function isActive(href: string): boolean {
    if (href === '/') return page.url.pathname === '/'
    return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`)
  }
</script>

<aside>
  <Grid direction="column">
    <Logo />
    {@render children?.()}
    {#if items.length > 0}
      <nav aria-label="Main navigation">
        <ul>
          {#each items as item (item.href)}
            <li>
              <a
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
              >
                <span>{item.label}</span>
              </a>
            </li>
          {/each}
        </ul>
      </nav>
    {/if}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <wa-button full onclick={() => (confirmLogout = true)}>
      <wa-icon slot="start" name="right-from-bracket"></wa-icon>
      Logout
    </wa-button>
  </Grid>

  <ConfirmDialog
    bind:open={confirmLogout}
    title="Logout"
    message="Are you sure you want to log out?"
    confirmLabel="Logout"
    action="/logout"
  />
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
