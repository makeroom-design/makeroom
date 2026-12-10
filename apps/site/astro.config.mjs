import { defineConfig } from 'astro/config'
import { SITE_URL } from './src/config.ts'

// The marketing site: plain static pages, no client framework.
export default defineConfig({
  site: SITE_URL || undefined,
  server: { port: 4321 },
  devToolbar: { enabled: false },
})
