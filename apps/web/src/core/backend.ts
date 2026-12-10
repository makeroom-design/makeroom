// The local core: a process on this computer that owns the designs and serves agents over MCP.
// The window talks to it over HTTP and one WebSocket.

import type { Backend, FileInfo, Info } from '../backend'

type Handler = (msg: any) => void

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`)
  return data as T
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

const enc = encodeURIComponent

/** True in the desktop app's hidden window, which only makes pictures and exports for agents. */
export const WORKER = typeof location !== 'undefined' && new URLSearchParams(location.search).has('worker')

/** The core's answer if there is one at this address, or null. */
export async function findCore(): Promise<Info | null> {
  try {
    const res = await fetch('/api/info', { signal: AbortSignal.timeout(1500) })
    const info = res.ok ? ((await res.json()) as Info) : null
    return info?.version ? info : null
  } catch {
    return null
  }
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, fail) => {
    const reader = new FileReader()
    reader.onload = () => ok(String(reader.result))
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(blob)
  })
}

export class CoreBackend implements Backend {
  kind = 'app' as const
  folderName: string
  responder?: (msg: any) => Promise<unknown>
  connected = false
  private ws?: WebSocket
  private handlers = new Set<Handler>()
  private file: string | null = null
  private queue: string[] = []
  private reqSeq = 0
  private acks = new Map<number, { ok: (v: any) => void; fail: (e: Error) => void }>()

  constructor(info: Info) {
    this.folderName = info.displayDir
    this.connect()
  }

  private connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${location.host}/ws`)
    this.ws = ws
    ws.onopen = () => {
      this.connected = true
      ws.send(JSON.stringify({ t: 'open', file: this.file, worker: WORKER }))
      for (const m of this.queue.splice(0)) ws.send(m)
      this.emit({ t: 'connection', connected: true })
    }
    ws.onclose = () => {
      this.connected = false
      this.emit({ t: 'connection', connected: false })
      setTimeout(() => this.connect(), 800)
    }
    ws.onmessage = async (ev) => {
      const msg = JSON.parse(ev.data)
      const ack = msg.reqId !== undefined ? this.acks.get(msg.reqId) : undefined
      if (msg.t === 'ack' && ack) {
        ack.ok(msg.created)
        this.acks.delete(msg.reqId)
      } else if (msg.t === 'error' && ack) {
        ack.fail(new Error(msg.message))
        this.acks.delete(msg.reqId)
      }
      // Anything else with a request id is the core asking this window to do something for an agent.
      if (msg.reqId && msg.t !== 'ack' && msg.t !== 'error') {
        try {
          if (!this.responder) throw new Error('No design is open in the window')
          this.raw({ t: 'reply', reqId: msg.reqId, data: await this.responder(msg) })
        } catch (e) {
          this.raw({ t: 'reply', reqId: msg.reqId, error: (e as Error).message })
        }
        return
      }
      this.emit(msg)
    }
  }

  private emit(msg: any) {
    for (const h of [...this.handlers]) h(msg)
  }

  private raw(msg: Record<string, unknown>) {
    const text = JSON.stringify(msg)
    if (this.connected && this.ws?.readyState === WebSocket.OPEN) this.ws.send(text)
    else this.queue.push(text)
  }

  on(h: Handler): () => void {
    this.handlers.add(h)
    return () => this.handlers.delete(h)
  }

  open(file: string | null): void {
    this.file = file
    this.raw({ t: 'open', file, worker: WORKER })
  }

  ops(ops: unknown[]): Promise<string[][]> {
    const reqId = ++this.reqSeq
    return new Promise((ok, fail) => {
      this.acks.set(reqId, { ok, fail })
      this.raw({ t: 'ops', reqId, ops })
    })
  }

  send(msg: { t: string; paused?: boolean; agent?: string }): void {
    this.raw(msg)
  }

  async info(): Promise<Info> {
    return { ...(await call<Info>('/api/info')), kind: 'app' }
  }

  files = () => call<FileInfo[]>('/api/files')
  templates = async () =>
    (
      await call<{ id: string; label: string; note: string; group?: string; thumb?: boolean }[]>(
        '/api/templates',
      )
    ).map(
      // Your own template can be saved again with a new picture, so its address changes each time Home loads.
      (t) => ({
        ...t,
        thumb: t.thumb
          ? `/api/templates/${enc(t.id)}.png${t.id.startsWith('mine:') ? `?v=${Date.now()}` : ''}`
          : null,
      }),
    )
  create = (name: string, template?: string, markup?: string) =>
    call<{ name: string }>('/api/files', json({ name, template, markup }))
  rename = (name: string, to: string) =>
    call<{ name: string }>(`/api/files/${enc(name)}/rename`, json({ to }))
  duplicate = (name: string) =>
    call<{ name: string }>(`/api/files/${enc(name)}/duplicate`, { method: 'POST' })
  trash = (name: string) => call(`/api/files/${enc(name)}`, { method: 'DELETE' })

  thumbUrl = async (file: FileInfo) =>
    file.hasThumb ? `/api/thumbs/${enc(file.name)}.png?v=${Math.round(file.thumbAt)}` : null
  saveThumb = (name: string, png: Blob) => call(`/api/thumbs/${enc(name)}.png`, { method: 'POST', body: png })
  assetUrl = async (src: string) => `/api/${src}`
  saveAsset = async (file: Blob, ext: string) =>
    (await call<{ src: string }>(`/api/assets?ext=${enc(ext)}`, { method: 'POST', body: file })).src

  async saveExport(fileName: string, data: Blob): Promise<string> {
    await call(`/api/exports/${enc(fileName)}`, { method: 'POST', body: data })
    return fileName
  }

  exportUrl = async (fileName: string) => `/api/exports/${enc(fileName)}`
  saveTemplate = async (name: string, markup: string, picture?: Blob) =>
    (
      await call<{ id: string }>(
        '/api/templates',
        json({ name, markup, picture: picture ? await dataUrl(picture) : undefined }),
      )
    ).id
  restore = (name: string) => call<{ name: string }>(`/api/files/${enc(name)}/restore`, { method: 'POST' })

  reveal = (what: { design: string } | { export: string }) =>
    call(
      'design' in what ? `/api/files/${enc(what.design)}/reveal` : `/api/exports/${enc(what.export)}/reveal`,
      {
        method: 'POST',
      },
    )
}
