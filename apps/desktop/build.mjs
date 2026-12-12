// Bundles the shell into three files Electron can run: the main process, the core, and the window's preload.
import { readFileSync } from 'node:fs'
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { changeLines, entryFor, parseChangelog } from '../../scripts/changelog.ts'

const node = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  // Some bundled dependencies still call require().
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
  logLevel: 'warning',
}

await Promise.all([
  build({ ...node, entryPoints: ['src/main.ts'], outfile: 'dist/main.mjs', external: ['electron'] }),
  build({
    ...node,
    entryPoints: ['src/core.ts'],
    outfile: 'dist/core.mjs',
    external: ['electron', 'bufferutil', 'utf-8-validate'],
  }),
  // A sandboxed preload has to be CommonJS.
  build({
    entryPoints: ['src/preload.ts'],
    outfile: 'dist/preload.cjs',
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    logLevel: 'warning',
  }),
])

// The menu bar icon sits next to the main file.
await mkdir('dist', { recursive: true })
for (const f of ['trayTemplate.png', 'trayTemplate@2x.png']) await copyFile(`build/${f}`, `dist/${f}`)

// What changed in this version goes in with the app, so it can say so after an update, offline too. It
// comes from CHANGELOG.md. Before the version is released, that is what is written under Unreleased.
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const changes = parseChangelog(readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8'))
const entry = entryFor(changes, version, true)
const lines = entry ? changeLines(entry) : []
// One change per line, so the app has nothing to work out.
if (lines.length) await writeFile('dist/release-notes.md', `${lines.map((l) => `- ${l}`).join('\n')}\n`)
else await rm('dist/release-notes.md', { force: true })
