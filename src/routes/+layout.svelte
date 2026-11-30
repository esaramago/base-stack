<script lang="ts">
  import '@/css/main.css'
  import '@awesome.me/webawesome/dist/styles/webawesome.css'
  import '@awesome.me/webawesome/dist/components/badge/badge.js'
  import '@awesome.me/webawesome/dist/components/button/button.js'
  import '@awesome.me/webawesome/dist/components/card/card.js'
  import '@awesome.me/webawesome/dist/components/icon/icon.js'
  import Header from '@/components/Header.svelte'
  import Sidebar from '@/components/Sidebar.svelte'
  import Footer from '@/components/Footer.svelte'
  import { dev } from '$app/environment'
  import { UMAMI_URL, UMAMI_WEBSITE_ID } from '@/lib/config'

  let { data, children } = $props()
</script>

<svelte:head>
  {#if !dev && UMAMI_URL && UMAMI_WEBSITE_ID}
    <script
      defer
      src="{UMAMI_URL}/script.js"
      data-website-id={UMAMI_WEBSITE_ID}
    ></script>
  {/if}
</svelte:head>

<div class={['wrapper', data.user ? 'logged-in' : '']}>
  {#if data.user}
    <Sidebar>
      <p>Modern, opinionated starter template for rapid development with SvelteKit, PocketBase, Docker, and WebAwesome, ready for production on Coolify.</p>
    </Sidebar>
  {/if}
  <div class="content">
    <Header />
    <main class="l-container">
      {@render children?.()}
    </main>
    <Footer />
  </div>
</div>

<style>
.wrapper {
  height: 100vh;
  overflow: auto;
  &.logged-in {
    @media (min-width: 1025px) {
      display: grid;
      grid-template-columns: 30rem 1fr;
    }
  }
}
.content {
  height: 100vh;
  overflow: auto;
}
</style>