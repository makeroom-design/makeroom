import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { changeLines, entryFor, parseChangelog } from '../../../scripts/changelog'
import { notesFrom } from '../src/update-text'

const SAMPLE = `# Changelog

Words about the file.

## [Unreleased]

### Added
- Something not out yet.

## [0.2.0] - 2026-12-20

### Summary
Walk looks like a real room.

### Added
- A real sky in Walk,
  with soft shadows.
- Menus stay inside the window.

### Fixed
- Undo works wherever the focus is.

## [0.1.0] - 2026-12-14

The first version.
`

test('each version has its date, summary and lists', () => {
  const [next, two, one] = parseChangelog(SAMPLE)
  expect(next).toMatchObject({ version: null, date: null })
  expect(two).toMatchObject({
    version: '0.2.0',
    date: '2026-12-20',
    summary: 'Walk looks like a real room.',
    groups: [
      { title: 'Added', items: ['A real sky in Walk, with soft shadows.', 'Menus stay inside the window.'] },
      { title: 'Fixed', items: ['Undo works wherever the focus is.'] },
    ],
  })
  // A summary can be written without its heading, and an entry needs no lists.
  expect(one).toMatchObject({ version: '0.1.0', summary: 'The first version.', groups: [] })
})

test('a version that is not released yet falls back to Unreleased only when asked', () => {
  const all = parseChangelog(SAMPLE)
  expect(entryFor(all, '0.2.0')?.date).toBe('2026-12-20')
  expect(entryFor(all, '0.3.0')).toBeUndefined()
  expect(entryFor(all, '0.3.0', true)?.version).toBeNull()
})

test("the app's notices show the lists, not the summary", () => {
  const all = parseChangelog(SAMPLE)
  const lines = changeLines(entryFor(all, '0.2.0')!)
  expect(lines).toEqual([
    'A real sky in Walk, with soft shadows.',
    'Menus stay inside the window.',
    'Undo works wherever the focus is.',
  ])
  // What the build writes into the app, read back the way the app reads it.
  expect(notesFrom(lines.map((l) => `- ${l}`).join('\n'), 5)).toEqual(lines)
  // An entry with no lists still has something to show.
  expect(changeLines(entryFor(all, '0.1.0')!)).toEqual(['The first version.'])
})

test('CHANGELOG.md itself can be read and has something to say', () => {
  const all = parseChangelog(readFileSync(new URL('../../../CHANGELOG.md', import.meta.url), 'utf8'))
  expect(all.length).toBeGreaterThan(0)
  for (const r of all) {
    if (r.version) expect(r.date, `${r.version} needs a date`).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  }
  // Unreleased may be empty right after a release. The newest entry with a version must say something.
  const newest = all.find((r) => r.version) ?? all[0]
  expect(newest.summary.length + newest.groups.length).toBeGreaterThan(0)
})

test('the lines the app shows from CHANGELOG.md are not cut off', () => {
  const all = parseChangelog(readFileSync(new URL('../../../CHANGELOG.md', import.meta.url), 'utf8'))
  for (const r of all) {
    // The update card shows the first three and the notice after an update the first five.
    for (const line of changeLines(r).slice(0, 5)) {
      expect(notesFrom(`- ${line}`), `"${line}" is over 110 characters`).toEqual([line])
    }
  }
})
