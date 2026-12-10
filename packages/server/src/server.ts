// The local server: files API, live sync over WebSocket, the built app, and (from stage 4) agent tools.

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseMakeRoom } from '@makeroom/engine'
import { fullRegistry } from '@makeroom/packs'
import { WebSocket, WebSocketServer } from 'ws'
import { type AgentId, agentStatus, connectAgent } from './connect.ts'
import { Hub, HubError, type Op } from './hub.ts'
import { refusal } from './security.ts'
import { cleanName, FileStore, StoreError } from './store.ts'
import { seedSamples, TEMPLATES, templateThumb } from './templates.ts'

export interface MakeRoomServer {
  http: Server
  hub: Hub
  store: FileStore
  port: number
  url: string
  close(): Promise<void>
  /** Ask an open tab to do something and wait for its answer (screenshots, opening a file). */
  askClient(file: string | null, msg: Record<string, unknown>, timeoutMs?: number): Promise<any>
  clients(): { file: string | null; worker: boolean }[]
}

export interface ServerOptions {
  dir: string
  port?: number
  host?: string
  webDist?: string
  /** Put sample designs in an empty folder the first time. */
  samples?: boolean
}

export const VERSION = '0.1.0'

const here = dirname(fileURLToPath(import.meta.url))
const DEFAULT_DIST = resolve(here, '../../../apps/web/dist')

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

/** The command agents run to reach Make Room over stdio, from this checkout. It starts Make Room if it isn't running. */
export function mcpCommand(): string[] {
  return ['npx', '--yes', 'tsx', resolve(here, 'cli.ts'), 'mcp']
}

/** A file-system failure in words a person can act on. Other errors keep their own message. */
export function plainError(e: unknown, dir: string): string {
  const code = (e as NodeJS.ErrnoException).code
  const where = displayDir(dir)
  if ((code === 'ENOENT' || code === 'ENOTDIR') && !existsSync(dir))
    return `The designs folder is missing: ${where}. Put it back to see your designs.`
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS')
    return `Make Room isn't allowed to change files in ${where}. Check that folder's permissions in Finder.`
  if (code === 'ENOSPC')
    return 'This disk is full, so Make Room could not save. Free some space and try again.'
  return (e as Error).message
}

export function displayDir(dir: string): string {
  const home = homedir()
  return dir.startsWith(home) ? `~${dir.slice(home.length)}` : dir
}

async function body(req: IncomingMessage, limit = 30 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > limit) throw new StoreError('Request too large', 413)
    chunks.push(c as Buffer)
  }
  return Buffer.concat(chunks)
}

function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(data))
}

interface Client {
  ws: WebSocket
  file: string | null
  /** The desktop app's hidden window, which only makes pictures and exports for agents. */
  worker: boolean
}

export type ToolHandler = (name: string, args: Record<string, unknown>, agent: string) => Promise<unknown>

export async function startServer(
  opts: ServerOptions,
  extra?: (s: MakeRoomServer) => {
    tool?: ToolHandler
    route?: (req: IncomingMessage, res: ServerResponse) => Promise<boolean>
  },
): Promise<MakeRoomServer> {
  const store = new FileStore(resolve(opts.dir))
  await store.init()
  if (opts.samples) await seedSamples(store)
  const hub = new Hub(store, fullRegistry())
  const dist = opts.webDist ?? DEFAULT_DIST
  const clients = new Set<Client>()
  const pending = new Map<
    string,
    { resolve: (v: any) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  >()
  let reqSeq = 0

  const send = (c: Client, msg: Record<string, unknown>) => {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(msg))
  }
  hub.listeners.add((file, msg) => {
    for (const c of clients) if (file === '*' || c.file === file) send(c, msg)
  })
  let filesTimer: NodeJS.Timeout | undefined
  hub.onFilesChanged = () => {
    if (filesTimer) clearTimeout(filesTimer)
    filesTimer = setTimeout(async () => {
      const files = await store.list().catch(() => [])
      for (const c of clients) if (!c.file) send(c, { t: 'files', files })
    }, 150)
  }
  hub.watch()

  let hooks: ReturnType<NonNullable<typeof extra>> = {}

  const api = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
    const method = req.method ?? 'GET'
    if (parts[1] === 'info')
      return json(res, 200, {
        version: VERSION,
        dir: store.dir,
        displayDir: displayDir(store.dir),
        port: core.port,
        url: core.url,
        mcp: { command: mcpCommand(), http: `${core.url}/mcp` },
        agents: hub.recentAgents(),
      })
    if (parts[1] === 'connect') {
      const mcpUrl = `${core.url}/mcp`
      if (method === 'POST') {
        const { agent } = JSON.parse((await body(req)).toString() || '{}') as { agent?: AgentId }
        if (!agent) throw new StoreError('Say which agent to connect')
        await connectAgent(agent, mcpUrl)
      }
      return json(res, 200, { url: mcpUrl, agents: await agentStatus(mcpUrl) })
    }
    if (parts[1] === 'templates' && parts[2] && method === 'GET') {
      const id = parts[2].replace(/\.png$/, '')
      const own = id.startsWith('mine:') ? store.templateThumbPath(id.slice(5)) : null
      const png = own ? (existsSync(own) ? await readFile(own) : null) : templateThumb(id)
      if (!png) return json(res, 404, { error: 'No picture for that template' })
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-cache' })
      return void res.end(png)
    }
    if (parts[1] === 'templates') {
      if (method === 'POST') {
        const { name, markup, picture } = JSON.parse(
          (await body(req, 20 * 1024 * 1024)).toString() || '{}',
        ) as { name?: string; markup?: string; picture?: string }
        if (!name || !markup) throw new StoreError('A template needs a name and markup')
        parseMakeRoom(markup)
        const png = picture?.startsWith('data:image/png;base64,')
          ? Buffer.from(picture.slice(22), 'base64')
          : undefined
        return json(res, 201, { id: `mine:${await store.saveTemplate(name, markup, png)}` })
      }
      const mine = await store.userTemplates()
      return json(res, 200, [
        ...TEMPLATES.map(({ id, label, note, group, thumb }) => ({ id, label, note, group, thumb: !!thumb })),
        ...mine.map(({ id, label, thumb }) => ({ id, label, note: 'Your template', group: 'mine', thumb })),
      ])
    }
    if (parts[1] === 'assets' && parts[2] && method === 'GET') {
      const path = store.assetPath(parts[2])
      if (!existsSync(path)) return json(res, 404, { error: 'No such picture' })
      res.writeHead(200, {
        'content-type': MIME[extname(path)] ?? 'application/octet-stream',
        'cache-control': 'max-age=31536000, immutable',
      })
      return void res.end(await readFile(path))
    }
    if (parts[1] === 'assets' && method === 'POST') {
      const ext = url.searchParams.get('ext') ?? 'png'
      return json(res, 201, { src: await store.writeAsset(await body(req), ext) })
    }
    if (parts[1] === 'exports' && parts[2]) {
      if (parts[3] === 'reveal' && method === 'POST') {
        const target = join(store.dir, 'exports', parts[2])
        if (process.platform === 'darwin') execFile('open', ['-R', target])
        else await (await import('open')).default(join(store.dir, 'exports'))
        return json(res, 200, { ok: true })
      }
      if (method === 'GET' && !parts[3]) {
        const path = join(store.dir, 'exports', parts[2])
        if (!path.startsWith(join(store.dir, 'exports')) || !existsSync(path))
          return json(res, 404, { error: 'No such export' })
        res.writeHead(200, {
          'content-type':
            MIME[extname(path)] ??
            (path.endsWith('.csv')
              ? 'text/csv; charset=utf-8'
              : path.endsWith('.pdf')
                ? 'application/pdf'
                : 'application/octet-stream'),
        })
        return void res.end(await readFile(path))
      }
      if (method === 'POST') {
        const path = await store.writeExport(parts[2], await body(req, 100 * 1024 * 1024))
        return json(res, 201, { path, displayPath: displayDir(path) })
      }
    }
    if (parts[1] === 'files' && parts.length === 2) {
      if (method === 'GET') return json(res, 200, await store.list())
      if (method === 'POST') {
        const input = JSON.parse((await body(req)).toString() || '{}') as {
          name?: string
          template?: string
          markup?: string
        }
        const tpl = [...(await store.userTemplates()), ...TEMPLATES].find(
          (t) => t.id === (input.template ?? 'blank'),
        )
        const markup = input.markup ?? tpl?.markup ?? TEMPLATES[0].markup
        parseMakeRoom(markup)
        const name = await store.create(input.name || tpl?.label || 'Untitled', markup)
        hub.onFilesChanged?.()
        return json(res, 201, { name })
      }
    }
    if (parts[1] === 'files' && parts[2]) {
      const name = cleanName(parts[2])
      const action = parts[3]
      if (!action && method === 'GET') {
        const f = await hub.open(name)
        return json(res, 200, { name, version: f.version, doc: f.doc, error: f.error })
      }
      if (!action && method === 'DELETE') {
        hub.forget(name)
        await store.trash(name)
        hub.onFilesChanged?.()
        return json(res, 200, { ok: true })
      }
      if (action === 'restore' && method === 'POST') {
        const back = await store.restore(name)
        hub.onFilesChanged?.()
        return json(res, 200, { name: back })
      }
      if (action === 'rename' && method === 'POST') {
        const { to } = JSON.parse((await body(req)).toString())
        if (hub.files.get(name)) await hub.save(hub.files.get(name)!)
        const next = await store.rename(name, to)
        await hub.renamed(name, next)
        for (const c of clients) if (c.file === name) c.file = next
        hub.onFilesChanged?.()
        return json(res, 200, { name: next })
      }
      if (action === 'duplicate' && method === 'POST') {
        if (hub.files.get(name)) await hub.save(hub.files.get(name)!)
        const next = await store.duplicate(name)
        hub.onFilesChanged?.()
        return json(res, 201, { name: next })
      }
      if (action === 'reveal' && method === 'POST') {
        const target = store.path(name)
        if (process.platform === 'darwin') execFile('open', ['-R', target])
        else await (await import('open')).default(store.dir)
        return json(res, 200, { ok: true })
      }
      if (action === 'markup' && method === 'GET') {
        const f = await hub.open(name)
        await hub.save(f)
        res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
        return void res.end(await store.read(name))
      }
    }
    if (parts[1] === 'thumbs' && parts[2]) {
      const name = cleanName(parts[2].replace(/\.png$/, ''))
      if (method === 'GET') {
        if (!existsSync(store.thumbPath(name))) return json(res, 404, { error: 'No thumbnail' })
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-cache' })
        return void res.end(await readFile(store.thumbPath(name)))
      }
      if (method === 'POST') {
        await store.writeThumb(name, await body(req))
        hub.onFilesChanged?.()
        return json(res, 200, { ok: true })
      }
    }
    if (parts[1] === 'tools' && parts[2] && method === 'POST' && hooks.tool) {
      const args = JSON.parse((await body(req)).toString() || '{}')
      const agent = String(req.headers['x-makeroom-agent'] ?? 'Agent')
      return json(res, 200, await hooks.tool(parts[2], args, agent))
    }
    json(res, 404, { error: `No route ${method} ${url.pathname}` })
  }

  const serveStatic = async (res: ServerResponse, pathname: string) => {
    if (!existsSync(join(dist, 'index.html'))) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      return res.end(
        '<p style="font-family:sans-serif">The Make Room app is not built yet. Run <code>pnpm --filter @makeroom/web build</code>, or use <code>pnpm dev</code>.</p>',
      )
    }
    let file = join(dist, pathname)
    if (!file.startsWith(dist) || !existsSync(file) || pathname === '/' || !extname(pathname))
      file = join(dist, 'index.html')
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
    res.end(await readFile(file))
  }

  const http = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const refused = refusal(req, core.port)
    if (refused) return json(res, 403, { error: refused })
    try {
      if (hooks.route && (await hooks.route(req, res))) return
      if (url.pathname.startsWith('/api/')) return await api(req, res, url)
      await serveStatic(res, url.pathname)
    } catch (e) {
      const status = e instanceof StoreError ? e.status : 400
      if (!res.headersSent) json(res, status, { error: plainError(e, store.dir) })
      else res.end()
      if (!(e instanceof StoreError || e instanceof HubError)) console.error(e)
    }
  })

  const wss = new WebSocketServer({ noServer: true })
  http.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/ws') || refusal(req, core.port)) return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })
  wss.on('connection', (ws) => {
    const client: Client = { ws, file: null, worker: false }
    clients.add(client)
    ws.on('close', () => clients.delete(client))
    ws.on('message', async (raw) => {
      let msg: any
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        return
      }
      try {
        if (msg.t === 'open') {
          client.file = msg.file ? cleanName(msg.file) : null
          client.worker = !!msg.worker
          if (client.file) {
            let f: Awaited<ReturnType<typeof hub.open>>
            try {
              f = await hub.open(client.file)
            } catch (e) {
              send(client, { t: 'missing', file: client.file, message: (e as Error).message })
              return
            }
            send(client, hub.docMessage(f))
            send(client, { t: 'activity', file: f.name, activity: hub.activityView(f) })
          } else send(client, { t: 'files', files: await store.list() })
        } else if (msg.t === 'ops' && client.file) {
          const { created } = await hub.apply(client.file, msg.ops as Op[], { who: 'person', agent: false })
          send(client, { t: 'ack', reqId: msg.reqId, created })
        } else if (msg.t === 'undo' && client.file) hub.undo(client.file)
        else if (msg.t === 'redo' && client.file) hub.redo(client.file)
        else if (msg.t === 'undo-run' && client.file) hub.undoRun(client.file, msg.agent)
        else if (msg.t === 'pause' && client.file) hub.setPaused(client.file, !!msg.paused, msg.agent)
        else if (msg.t === 'reply' && pending.has(msg.reqId)) {
          const p = pending.get(msg.reqId)!
          clearTimeout(p.timer)
          pending.delete(msg.reqId)
          if (msg.error) p.reject(new Error(msg.error))
          else p.resolve(msg.data)
        }
      } catch (e) {
        send(client, { t: 'error', reqId: msg.reqId, message: plainError(e, store.dir) })
      }
    })
  })

  const port = await new Promise<number>((ok, fail) => {
    http.once('error', fail)
    http.listen(opts.port ?? 4646, opts.host ?? '127.0.0.1', () => {
      const addr = http.address()
      ok(typeof addr === 'object' && addr ? addr.port : (opts.port ?? 4646))
    })
  })

  const core: MakeRoomServer = {
    http,
    hub,
    store,
    port,
    url: `http://localhost:${port}`,
    clients: () => [...clients].map((c) => ({ file: c.file, worker: c.worker })),
    askClient(file, msg, timeoutMs = 15_000) {
      const target = [...clients].find(
        (c) => (file ? c.file === file : true) && c.ws.readyState === WebSocket.OPEN,
      )
      if (!target) return Promise.reject(new Error('NO_TAB'))
      const reqId = `r${++reqSeq}`
      return new Promise((ok, fail) => {
        const timer = setTimeout(() => {
          pending.delete(reqId)
          fail(new Error('The Make Room tab did not answer in time'))
        }, timeoutMs)
        pending.set(reqId, { resolve: ok, reject: fail, timer })
        send(target, { ...msg, reqId })
      })
    },
    async close() {
      await hub.flush()
      hub.close()
      for (const c of clients) c.ws.close()
      wss.close()
      // An agent's open connection would keep the server waiting, so they're ended here, not waited on.
      await new Promise<void>((ok) => {
        http.close(() => ok())
        http.closeAllConnections()
      })
    },
  }
  if (extra) hooks = extra(core)
  return core
}
