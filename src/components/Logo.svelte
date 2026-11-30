<script lang="ts">
import Grid from '@/components/Grid.svelte'
import { WEBSITE_TITLE } from '@/lib/config'
</script>

<Grid align="center" gap="s">
  <wa-icon name="cubes-stacked" variant="solid"></wa-icon>
  <strong>{WEBSITE_TITLE}</strong>
</Grid>