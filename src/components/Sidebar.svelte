<script lang="ts">
  import { page } from '$app/state'
  import type { Snippet } from 'svelte'
  import '@awesome.me/webawesome/dist/components/drawer/drawer.js'
  import ConfirmDialog from '@/components/ConfirmDialog.svelte'
  import Grid from '@/components/Grid.svelte'
  import Logo from './Logo.svelte'
  import { onlySelf } from '@/lib/events'
  import type { NavItem } from '@/types/navigation'

  interface Props {
    items?: NavItem[]
    mobileOpen?: boolean
    children?: Snippet
  }

  let { items = [], mobileOpen = $bindable(false), children }: Props = $props()
  let confirmLogout = $state(false)

  function isActive(href: string): boolean {
    if (href === '/') return page.url.pathname === '/'
    return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`)
  }

  function handleLogoutClick() {
    mobileOpen = false
    confirmLogout = true
  }
</script>

{#snippet sidebarContent(closeOnNavigate: boolean)}
  {@render children?.()}
  {#if items.length > 0}
    <nav aria-label="Main navigation">
      <ul>
        {#each items as item (item.href)}
          <li>
            <a
              href={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              onclick={closeOnNavigate ? () => (mobileOpen = false) : undefined}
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
  <wa-button full onclick={handleLogoutClick}>
    <wa-icon slot="start" name="right-from-bracket"></wa-icon>
    Logout
  </wa-button>
{/snippet}

<aside>
  <Grid direction="column">
    <Logo />
    {@render sidebarContent(false)}
  </Grid>
</aside>

<wa-drawer
  placement="start"
  light-dismiss
  open={mobileOpen}
  onwa-after-hide={onlySelf(() => (mobileOpen = false))}
>
  <span slot="label">
    <Logo />
  </span>
  <Grid direction="column">
    {@render sidebarContent(true)}
  </Grid>
</wa-drawer>

<ConfirmDialog
  bind:open={confirmLogout}
  title="Logout"
  message="Are you sure you want to log out?"
  confirmLabel="Logout"
  action="/logout"
/>

<style>
aside {
  position: sticky;
  top: 0;
  height: 100dvh;
  overflow-y: auto;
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
