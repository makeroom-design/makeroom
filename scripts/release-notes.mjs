// Prints what changed in one version, from CHANGELOG.md. The release workflow uses it twice: to stop a
// release that has no dated entry, and to fill in the GitHub release's notes.
//   node scripts/release-notes.mjs 0.2.0
import { readFileSync } from 'node:fs'
import { entryFor, parseChangelog } from './changelog.ts'

const version = process.argv[2]
if (!version) {
  console.error('Say which version: node scripts/release-notes.mjs 0.2.0')
  process.exit(1)
}
const entry = entryFor(
  parseChangelog(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8')),
  version,
)
if (!entry?.date) {
  console.error(
    `CHANGELOG.md has no dated entry for ${version}. Rename "## [Unreleased]" to "## [${version}] - ${new Date().toISOString().slice(0, 10)}" and add a new empty Unreleased above it.`,
  )
  process.exit(1)
}
if (!entry.body) {
  console.error(`The entry for ${version} in CHANGELOG.md is empty.`)
  process.exit(1)
}
console.log(entry.body)
