// Tells crawlers they may read everything, and where the sitemap is once the site has an address.
import type { APIRoute } from 'astro'
import { SITE_URL } from '../config'

export const GET: APIRoute = () => {
  const lines = ['User-agent: *', 'Allow: /']
  if (SITE_URL) lines.push('', `Sitemap: ${SITE_URL}/sitemap.xml`)
  return new Response(`${lines.join('\n')}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
}
