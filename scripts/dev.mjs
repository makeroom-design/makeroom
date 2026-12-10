// Runs the Make Room server (watch mode) and the Vite dev server together.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

// Exports embed a small viewer script; build it once if it isn't there.
if (!existsSync('apps/web/public/viewer.js'))
  spawnSync('pnpm', ['--filter', '@makeroom/web', 'build:viewer'], { stdio: 'inherit' })

const env = {
  ...process.env,
  MAKEROOM_DIR: process.env.MAKEROOM_DIR ?? `${process.cwd()}/designs`,
  MAKEROOM_DEV: '1',
}
const procs = [
  spawn('pnpm', ['exec', 'tsx', 'watch', 'packages/server/src/cli.ts', '--no-open'], {
    stdio: 'inherit',
    env,
  }),
  spawn('pnpm', ['--filter', '@makeroom/web', 'dev'], { stdio: 'inherit', env }),
]
const stop = () => {
  for (const p of procs) p.kill()
  process.exit()
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
