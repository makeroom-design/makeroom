// Reads CHANGELOG.md. One file says what changed in each version, and four things read it: the GitHub
// release, the app's "Update available" card, its "What's new" notice after an update, and the website.

export interface Release {
  /** The version number, or null for what is written but not released yet. */
  version: string | null
  /** The day it was released, as 2026-12-31, or null when it has not been. */
  date: string | null
  /** The paragraph that opens the entry. */
  summary: string
  /** The lists under it: Added, Changed, Fixed and so on. */
  groups: { title: string; items: string[] }[]
  /** The entry as it is written, without its heading. */
  body: string
}

const HEADING = /^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?[ \t]*$/

export function parseChangelog(text: string): Release[] {
  const releases: Release[] = []
  let lines: string[] | null = null
  let head: RegExpExecArray | null = null
  const close = () => {
    if (!head || !lines) return
    const version = head[1].toLowerCase() === 'unreleased' ? null : head[1]
    releases.push({ version, date: head[2] ?? null, ...read(lines), body: lines.join('\n').trim() })
  }
  for (const line of text.split('\n')) {
    const next = HEADING.exec(line)
    if (next) {
      close()
      head = next
      lines = []
    } else lines?.push(line)
  }
  close()
  return releases
}

/** Split one entry into its summary and its lists. */
function read(lines: string[]): Pick<Release, 'summary' | 'groups'> {
  const summary: string[] = []
  const groups: Release['groups'] = []
  let group: Release['groups'][number] | null = null
  for (const raw of lines) {
    const line = raw.trim()
    const title = /^### (.+)$/.exec(line)?.[1]
    if (title) {
      group = /^summary$/i.test(title) ? null : { title, items: [] }
      if (group) groups.push(group)
    } else if (!line) {
    } else if (!group) summary.push(line)
    else if (/^[-*] /.test(line)) group.items.push(line.slice(2).trim())
    // A list item that runs on to the next line.
    else if (group.items.length) group.items[group.items.length - 1] += ` ${line}`
  }
  return { summary: summary.join(' '), groups: groups.filter((g) => g.items.length) }
}

/** The entry for one version. Before that version is released, what is written under Unreleased. */
export function entryFor(releases: Release[], version: string, orUnreleased = false): Release | undefined {
  return (
    releases.find((r) => r.version === version) ??
    (orUnreleased ? releases.find((r) => r.version === null) : undefined)
  )
}

/** An entry as one change per line, for the app's notices: its lists in order, or its summary without any. */
export function changeLines(entry: Release): string[] {
  const items = entry.groups.flatMap((g) => g.items)
  return items.length ? items : entry.summary ? [entry.summary] : []
}
