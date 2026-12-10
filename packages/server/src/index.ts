import { mcpHttpHandler } from './mcp.ts'
import { type MakeRoomServer, type ServerOptions, startServer, VERSION } from './server.ts'
import { createTools } from './tools.ts'

export * from './hub.ts'
export * from './mcp.ts'
export * from './server.ts'
export * from './store.ts'
export * from './tools.ts'

/** Start Make Room: files, live sync, the app, and agent tools over HTTP. */
export async function startMakeRoom(
  opts: ServerOptions & { openBrowser?: boolean; renderIn?: (url: string) => Promise<void> },
): Promise<MakeRoomServer> {
  return startServer(opts, (core) => {
    const run = createTools(core, {
      openBrowser: opts.openBrowser
        ? async (url) => void (await (await import('open')).default(url))
        : undefined,
      renderIn: opts.renderIn,
    })
    return { tool: run, route: mcpHttpHandler(run, VERSION) }
  })
}
