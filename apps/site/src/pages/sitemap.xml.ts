// The list of pages for search engines. Addresses are complete once SITE_URL in src/config.ts is set;
// until then robots.txt does not point here.
import type { APIRoute } from 'astro'
import { SITE_URL } from '../config'
import { PAGES } from '../data/pages'

/** Every page on the site, most important first. */
export const PATHS = [
  '/',
  ...PAGES.map((p) => `/${p.slug}`),
  '/guides/how-to-draw-a-floor-plan',
  '/whats-new',
]

export const GET: APIRoute = () => {
  const urls = PATHS.map(
    (path) => `  <url><loc>${SITE_URL}${path === '/' && SITE_URL ? '/' : path}</loc></url>`,
  )
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8' } })
}
