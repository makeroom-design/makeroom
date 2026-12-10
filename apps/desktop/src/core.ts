// The core, run in its own process by the shell: design files, live sync and the MCP server.
// If it crashes the window survives and the shell starts it again.

import { startMakeRoom } from '@makeroom/server'

interface ParentPort {
  postMessage(msg: unknown): void
  on(event: 'message', fn: (e: { data: { t?: string } }) => void): void
}
const parent = (process as unknown as { parentPort: ParentPort }).parentPort

const dir = process.env.MAKEROOM_DIR
if (!dir) throw new Error('MAKEROOM_DIR is not set')

try {
  const server = await startMakeRoom({
    dir,
    port: Number(process.env.MAKEROOM_PORT ?? 4646),
    webDist: process.env.MAKEROOM_WEB_DIST,
    samples: process.env.MAKEROOM_SAMPLES !== '0',
    // Pictures and exports for agents are made in a window the shell keeps out of sight.
    renderIn: async (url) => parent.postMessage({ t: 'render', url }),
  })
  parent.postMessage({ t: 'ready', url: server.url })
  parent.on('message', async (e) => {
    if (e.data.t !== 'stop') return
    // Write anything not saved yet before going away.
    await server.close().catch(() => {})
    process.exit(0)
  })
} catch (e) {
  parent.postMessage({ t: 'failed', message: (e as Error).message })
  process.exit(1)
}
