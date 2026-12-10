// Bundles the shell into three files Electron can run: the main process, the core, and the window's preload.
import { copyFile, mkdir } from 'node:fs/promises'
import { build } from 'esbuild'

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
