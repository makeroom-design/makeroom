// makeroom          start Make Room and open it in the browser
// makeroom mcp   connect an agent over stdio (starts Make Room if it isn't running)

import { homedir } from 'node:os'
import { join } from 'node:path'
import { VERSION } from './server.ts'

const args = process.argv.slice(2)
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const port = Number(flag('port') ?? process.env.MAKEROOM_PORT ?? 4646)
const dir = flag('dir') ?? process.env.MAKEROOM_DIR ?? join(homedir(), 'Make Room')

async function running(): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(800) })
    return res.ok && (await res.json()).version !== undefined
  } catch {
    return false
  }
}

async function main() {
  if (args[0] === 'mcp') {
    const { runStdio } = await import('./mcp-stdio.ts')
    await runStdio({ port, dir })
    return
  }
  if (args.includes('--version')) {
    console.log(VERSION)
    return
  }
  const open = !args.includes('--no-open') && !process.env.MAKEROOM_DEV
  if (await running()) {
    console.log(`Make Room is already running at http://localhost:${port}`)
    if (open) await (await import('open')).default(`http://localhost:${port}`)
    return
  }
  const { startMakeRoom } = await import('./index.ts')
  const server = await startMakeRoom({ dir, port, openBrowser: !process.env.MAKEROOM_DEV, samples: true })
  console.log(`Make Room ${VERSION} is running at ${server.url}`)
  console.log(`Designs are saved in ${dir}`)
  if (open) await (await import('open')).default(server.url)
  const stop = async () => {
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
