// The core listens only on this computer, but a web page open in the person's browser can still send
// requests to localhost. These checks turn those away, so only Make Room's own window and local agents get in.

import type { IncomingMessage } from 'node:http'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Other local addresses allowed to show the editor: the dev server, when running from source. */
const extraOrigins = (): string[] =>
  (process.env.MAKEROOM_ALLOW_ORIGINS ?? (process.env.MAKEROOM_DEV ? 'http://localhost:5173' : ''))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

/** Why a request is refused, or null when it may go ahead. */
export function refusal(req: IncomingMessage, port: number): string | null {
  const extra = extraOrigins()
  // A site that points its own name at 127.0.0.1 still sends its own name as the host.
  const host = String(req.headers.host ?? '')
  const hostName = host.replace(/:\d+$/, '')
  if (!LOOPBACK.has(hostName) && !extra.some((o) => new URL(o).host === host))
    return 'Make Room only answers at localhost'
  // Agents and command-line tools send no origin. Browsers do, on anything that could change a design.
  const origin = req.headers.origin
  if (origin !== undefined) {
    const own = [`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://[::1]:${port}`]
    if (!own.includes(origin) && !extra.includes(origin))
      return 'Make Room does not take requests from other sites'
  }
  // Image and script tags on other sites carry no origin, so the browser's own label is checked too.
  // Opening Make Room's address as a page is fine wherever the link came from: the other site can't read it.
  const site = req.headers['sec-fetch-site']
  const opening = req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate'
  if (origin === undefined && !opening && (site === 'cross-site' || site === 'same-site'))
    return 'Make Room does not take requests from other sites'
  return null
}
