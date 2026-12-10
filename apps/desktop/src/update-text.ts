// The words the update card shows, worked out from what the release and the updater hand back. The card
// never names where releases are kept: to the person it is just "the update". Kept apart
// from Electron so it can be checked on its own.

/** What the window is told about updates. One of these at a time. */
export type UpdateState =
  /** Nothing to show. */
  | { s: 'idle'; current: string }
  /** The person asked, and the answer isn't back yet. */
  | { s: 'checking'; current: string }
  /** The person asked, and there is nothing newer. */
  | { s: 'latest'; current: string }
  /** The person asked, and the answer never came. */
  | { s: 'unreachable'; current: string; reason: string }
  | { s: 'available'; current: string; version: string; bytes?: number; notes: string[]; page?: string }
  | { s: 'downloading'; current: string; version: string; done: number; total: number; page?: string }
  | { s: 'ready'; current: string; version: string }
  | { s: 'failed'; current: string; version: string; reason: string; page?: string }
  /** This is the first time this version has opened, after an older one. */
  | { s: 'updated'; current: string; from: string; notes: string[]; page?: string }

/** Where this copy looks for updates and where its links lead. */
export interface UpdateHome {
  /** A web folder that holds latest-mac.yml and the release's .zip. */
  feed: string
  /** The page that lists every change. */
  changes?: string
  /** The page to get Make Room from by hand, when an update will not download. */
  download?: string
}

/**
 * Read the "updates" part of package.json: { feed, site }. `feed` is the web folder with the release
 * files, `site` is the website. Without a feed this copy has nowhere to look.
 */
export function updateHome(updates: unknown): UpdateHome | null {
  const { feed, site } = (updates ?? {}) as { feed?: unknown; site?: unknown }
  const web = (v: unknown) =>
    typeof v === 'string' && /^https?:\/\/\S+$/.test(v) ? v.replace(/\/+$/, '') : null
  const at = web(feed)
  if (!at) return null
  const home = web(site)
  return home ? { feed: at, changes: `${home}/whats-new/`, download: `${home}/` } : { feed: at }
}

/** True when version `a` comes after `b`: "0.10.0" is after "0.9.3". */
export function newer(a: string, b: string): boolean {
  const parts = (v: string) => v.split(/[.-]/).map((n) => Number.parseInt(n, 10) || 0)
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  }
  return false
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }

function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (all, name: string) => ENTITIES[name] ?? all)
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The first few lines of a release's notes, as plain text. They may arrive as HTML, plain lines or
 * Markdown. List items win; without a list, each line is one note.
 */
export function notesFrom(raw: unknown, most = 3): string[] {
  const text = Array.isArray(raw)
    ? raw.map((r) => (r as { note?: string }).note ?? '').join('\n')
    : typeof raw === 'string'
      ? raw
      : ''
  const items = [...text.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => plain(m[1]))
  const lines = items.length
    ? items
    : text
        .replace(/<\/(p|h\d|div)>|<br\s*\/?>/gi, '\n')
        .split('\n')
        // A heading says what kind of notes follow; it isn't one itself.
        .filter((l) => !/^\s*(#|<h\d)/i.test(l))
        .map((l) => plain(l).replace(/^[-*•]\s+/, ''))
  return lines
    .filter((l) => l.length > 1)
    .slice(0, most)
    .map((l) => (l.length > 110 ? `${l.slice(0, 107).trimEnd()}…` : l))
}

export function megabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`
}

/** Why a download or install stopped, in words that say what happened. */
export function whyFailed(message: string, done?: number): string {
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|ERR_NETWORK_CHANGED/i.test(message))
    return 'This Mac went offline'
  if (/code signature|not signed|signature/i.test(message))
    return 'macOS would not install it, because this copy of Make Room is not signed by its maker'
  if (/sha512|checksum/i.test(message)) return 'The file that arrived was damaged'
  if (/ENOSPC/i.test(message)) return 'This Mac ran out of disk space'
  if (/\b(404|403|5\d\d)\b/.test(message))
    return `The download server answered with an error (${/\b(404|403|5\d\d)\b/.exec(message)?.[1]})`
  if (done) return `The connection dropped at ${megabytes(done)}`
  return 'The connection dropped'
}

/** Why a check for updates got no answer. */
export function whyUnreachable(message: string): string {
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|ERR_NETWORK_CHANGED/i.test(message))
    return 'This Mac is offline'
  return 'The update server did not answer'
}
