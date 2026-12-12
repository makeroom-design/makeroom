import { expect, test } from 'vitest'
import {
  megabytes,
  newer,
  notesFrom,
  releasePage,
  updateHome,
  whyFailed,
  whyUnreachable,
} from '../src/update-text'

test('release notes in HTML become a few plain lines', () => {
  const html =
    '<h2>What&#39;s new</h2><ul><li>Walk view has a <strong>real sky</strong> &amp; soft shadows.</li>' +
    '<li>Menus stay inside the window.</li><li>Cmd+Z works everywhere.</li><li>A fourth thing.</li></ul>'
  expect(notesFrom(html)).toEqual([
    'Walk view has a real sky & soft shadows.',
    'Menus stay inside the window.',
    'Cmd+Z works everywhere.',
  ])
})

test('plain and Markdown notes work too, and headings are left out', () => {
  // A list wins over the sentences around it, as it does in HTML.
  expect(notesFrom('## Changes\n- Faster walk\n* Fewer bugs\n\nThanks')).toEqual([
    'Faster walk',
    'Fewer bugs',
  ])
  expect(notesFrom('Faster walk\nFewer bugs')).toEqual(['Faster walk', 'Fewer bugs'])
  expect(notesFrom('<p>One fix.</p><p>Another fix.</p>')).toEqual(['One fix.', 'Another fix.'])
  expect(notesFrom(null)).toEqual([])
  expect(notesFrom([{ version: '0.2.0', note: '<li>From a list of releases</li>' }])).toEqual([
    'From a list of releases',
  ])
})

test('a very long note is cut short', () => {
  const [line] = notesFrom(`- ${'word '.repeat(60)}`)
  expect(line.length).toBeLessThanOrEqual(108)
  expect(line.endsWith('…')).toBe(true)
})

test('a failed download says what happened', () => {
  expect(whyFailed('net::ERR_INTERNET_DISCONNECTED')).toBe('This Mac went offline')
  expect(whyFailed('socket hang up', 41_000_000)).toBe('The connection dropped at 41 MB')
  expect(whyFailed('socket hang up')).toBe('The connection dropped')
  expect(whyFailed('Could not get code signature for running application')).toMatch(/not signed/)
  expect(whyFailed('Cannot download: 404')).toBe('The download server answered with an error (404)')
  expect(megabytes(96_300_000)).toBe('96 MB')
  expect(whyUnreachable('net::ERR_CONNECTION_REFUSED')).toBe('The update server did not answer')
  expect(whyUnreachable('net::ERR_INTERNET_DISCONNECTED')).toBe('This Mac is offline')
})

test('updates are off until package.json names a repository', () => {
  expect(updateHome(undefined)).toBeNull()
  expect(updateHome({ owner: '', repo: '' })).toBeNull()
  expect(updateHome({ owner: 'makeroom-design' })).toBeNull()
  // A name is only a name: nothing that could turn into another address.
  expect(updateHome({ owner: 'evil.example/x', repo: 'makeroom' })).toBeNull()
})

test('the links on the update card lead to the releases', () => {
  const home = updateHome({ owner: 'makeroom-design', repo: 'makeroom' })
  expect(home).toEqual({
    owner: 'makeroom-design',
    repo: 'makeroom',
    source: 'https://github.com/makeroom-design/makeroom',
    changes: 'https://github.com/makeroom-design/makeroom/releases',
    download: 'https://github.com/makeroom-design/makeroom/releases/latest',
  })
  expect(releasePage(home!, '0.2.0')).toBe('https://github.com/makeroom-design/makeroom/releases/tag/v0.2.0')
})

test('a version is newer by its numbers, not its letters', () => {
  expect(newer('0.10.0', '0.9.3')).toBe(true)
  expect(newer('1.0.0', '0.9.9')).toBe(true)
  expect(newer('0.1.0', '0.1.0')).toBe(false)
  expect(newer('0.1.0', '0.2.0')).toBe(false)
})
