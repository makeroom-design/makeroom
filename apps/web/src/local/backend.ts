// Everything a server used to do, done in the tab: hold open designs, undo, save to the folder, notice
// edits made to the files from outside (an agent, a text editor) and write checks back for agents to read.

import { Hub, type Op, parseMakeRoom } from '@makeroom/engine'
import { type Backend, type FileInfo, type Info, setBackend, type TemplateInfo } from '../backend'
import { registry } from '../registry'
import { Feedback } from './feedback'
import { cleanName, FolderStore } from './store'
import { seedSamples, TEMPLATES } from './templates'

export const VERSION = '0.1.0'

type Handler = (msg: any) => void

/** Edits made to a file from outside the tab are shown as an agent at work. */
const OUTSIDE = 'Agent'

export class FolderBackend implements Backend {
  store: FolderStore
  hub: Hub
  feedback: Feedback
  private handlers = new Set<Handler>()
  private current: string | null = null
  private known = new Map<string, number>()
  private listed = ''
  private scanning = false
  private again = false
  private first = true
  /** Designs this tab just wrote, and ones another Make Room tab did, so they don't count as outside edits. */
  private own = new Map<string, number>()
  private peers = new Map<string, number>()
  /** Open designs missing from the folder, and for how many looks in a row. */
  private gone = new Map<string, number>()
  /** Designs changed from outside while not open: name → when. */
  private outside = new Map<string, number>()
  private channel = new BroadcastChannel('makeroom-writes')

  constructor(
    root: FileSystemDirectoryHandle,
    public folderName: string,
    public kind: 'folder' | 'browser',
  ) {
    this.store = new FolderStore(root)
    const write = this.store.write.bind(this.store)
    this.store.write = async (name, text) => {
      this.wrote(name)
      await write(name, text)
    }
    this.hub = new Hub(this.store, registry)
    this.hub.fileEditor = { who: OUTSIDE, agent: true }
    this.hub.listeners.add((file, msg) => {
      if (file === '*' || file === this.current) this.emit(msg)
    })
    this.hub.onFilesChanged = () => void this.scan()
    this.feedback = new Feedback(this.store, () => this.current)
    this.channel.onmessage = (e) => this.peers.set(String(e.data), Date.now())
  }

  async start(): Promise<void> {
    await this.feedback.guide()
    await this.scan()
    const Observer = (window as any).FileSystemObserver
    if (Observer) {
      try {
        await new Observer(() => void this.scan()).observe(this.store.root)
      } catch {}
    }
    // The timer is the fallback; browsers slow it down in background tabs, the observer isn't.
    setInterval(() => void this.scan(), 1000)
    window.addEventListener('pagehide', () => void this.hub.flush())
  }

  private wrote(name: string): void {
    this.own.set(name, Date.now())
    this.channel.postMessage(name)
  }

  private recent(map: Map<string, number>, name: string): boolean {
    return Date.now() - (map.get(name) ?? 0) < 3000
  }

  private emit(msg: any): void {
    for (const h of [...this.handlers]) h(msg)
  }

  /** Look at the folder: pick up outside edits, new and removed designs. */
  async scan(): Promise<void> {
    if (this.scanning) {
      this.again = true
      return
    }
    this.scanning = true
    try {
      const files = await this.store.list()
      const touched = files.filter((f) => this.known.get(f.name) !== f.updatedAt).map((f) => f.name)
      this.known = new Map(files.map((f) => [f.name, f.updatedAt]))
      for (const name of touched) {
        const open = this.hub.files.get(name)
        const peer = this.recent(this.peers, name)
        if (open) {
          // The hub knows its own saves by their text, so anything else came from outside this tab.
          const was = this.hub.fileEditor
          if (peer) this.hub.fileEditor = { who: 'person', agent: false }
          await this.hub.reloadFromDisk(name)
          this.hub.fileEditor = was
        } else if (!this.first && !peer && !this.recent(this.own, name)) this.outside.set(name, Date.now())
        this.feedback.schedule(name)
      }
      for (const name of [...this.hub.files.keys()]) {
        if (this.known.has(name)) {
          this.gone.delete(name)
          continue
        }
        // A file is briefly absent while something rewrites it, so only believe it after a few looks.
        const looks = (this.gone.get(name) ?? 0) + 1
        this.gone.set(name, looks)
        if (looks < 3 || (await this.store.exists(name))) continue
        this.gone.delete(name)
        this.hub.forget(name)
        if (name === this.current)
          this.emit({ t: 'missing', file: name, message: `"${name}" was moved or deleted.` })
      }
      const listed = JSON.stringify(files)
      if (listed !== this.listed) {
        this.listed = listed
        if (!this.current) this.emit({ t: 'files', files })
      }
      this.first = false
    } catch (e) {
      this.emit({ t: 'folder-error', message: (e as Error).message })
    } finally {
      this.scanning = false
      if (this.again) {
        this.again = false
        void this.scan()
      }
    }
  }

  agents(): { name: string; last: number; file: string }[] {
    const out = this.hub.recentAgents()
    for (const [file, last] of this.outside)
      if (!out.some((a) => a.file === file)) out.push({ name: OUTSIDE, last, file })
    return out.sort((a, b) => b.last - a.last)
  }

  // The live connection the editor and Home listen to.

  on(h: Handler): () => void {
    this.handlers.add(h)
    return () => this.handlers.delete(h)
  }

  open(file: string | null): void {
    this.current = file ? cleanName(file) : null
    const name = this.current
    void (async () => {
      if (!name) return this.emit({ t: 'files', files: await this.store.list() })
      try {
        const f = await this.hub.open(name)
        if (this.current !== name) return
        this.emit(this.hub.docMessage(f))
        this.emit({ t: 'activity', file: f.name, activity: this.hub.activityView(f) })
      } catch (e) {
        this.emit({ t: 'missing', file: name, message: (e as Error).message })
      }
    })()
  }

  async ops(ops: unknown[]): Promise<string[][]> {
    if (!this.current) throw new Error('No design is open')
    const { created } = await this.hub.apply(this.current, ops as Op[], { who: 'person', agent: false })
    return created
  }

  send(msg: { t: string; paused?: boolean; agent?: string }): void {
    const name = this.current
    if (!name) return
    if (msg.t === 'undo') this.hub.undo(name)
    else if (msg.t === 'redo') this.hub.redo(name)
    else if (msg.t === 'undo-run') this.hub.undoRun(name, msg.agent)
    else if (msg.t === 'pause') this.hub.setPaused(name, !!msg.paused, msg.agent)
  }

  // Files.

  async templates(): Promise<TemplateInfo[]> {
    const mine = await this.store.userTemplates()
    return [
      ...TEMPLATES.map(({ id, label, note, group, thumb }) => ({ id, label, note, group, thumb })),
      ...mine.map(({ id, label }) => ({ id, label, note: 'Your template', group: 'mine' })),
    ]
  }

  async create(name: string, template?: string, markup?: string): Promise<{ name: string }> {
    const tpl = [...(await this.store.userTemplates()), ...TEMPLATES].find(
      (t) => t.id === (template ?? 'blank'),
    )
    const text = markup ?? tpl?.markup ?? TEMPLATES[0].markup
    parseMakeRoom(text)
    const made = await this.store.create(name || tpl?.label || 'Untitled', text)
    this.wrote(made)
    void this.scan()
    return { name: made }
  }

  async rename(name: string, to: string): Promise<{ name: string }> {
    const from = cleanName(name)
    const open = this.hub.files.get(from)
    if (open) await this.hub.save(open)
    const target = await this.store.rename(from, to)
    this.wrote(target)
    await this.hub.renamed(from, target)
    await this.feedback.forget(from)
    void this.scan()
    return { name: target }
  }

  async duplicate(name: string): Promise<{ name: string }> {
    const open = this.hub.files.get(cleanName(name))
    if (open) await this.hub.save(open)
    const copy = await this.store.duplicate(name)
    this.wrote(copy)
    void this.scan()
    return { name: copy }
  }

  async trash(name: string): Promise<void> {
    const clean = cleanName(name)
    this.hub.forget(clean)
    await this.store.trash(clean)
    await this.feedback.forget(clean)
    void this.scan()
  }

  async saveThumb(name: string, png: Blob): Promise<void> {
    await this.store.writeThumb(name, png)
    void this.scan()
  }

  async saveTemplate(name: string, markup: string): Promise<string> {
    if (!name || !markup) throw new Error('A template needs a name and markup')
    parseMakeRoom(markup)
    return `mine:${await this.store.saveTemplate(name, markup)}`
  }

  files(): Promise<FileInfo[]> {
    return this.store.list()
  }

  async info(): Promise<Info> {
    return {
      version: VERSION,
      dir: this.folderName,
      displayDir: this.kind === 'browser' ? 'Saved in this browser' : this.folderName,
      kind: this.kind,
      agents: this.agents(),
    }
  }

  thumbUrl = (file: FileInfo) => this.store.thumbUrl(file.name)
  assetUrl = (src: string) => this.store.assetUrl(src)
  saveAsset = (file: Blob, ext: string) => this.store.writeAsset(file, ext)
  saveExport = (fileName: string, data: Blob) => this.store.writeExport(fileName, data)
  exportUrl = (fileName: string) => this.store.exportUrl(fileName)
}

export async function startBackend(
  root: FileSystemDirectoryHandle,
  name: string,
  kind: 'folder' | 'browser',
  fresh: boolean,
): Promise<FolderBackend> {
  const b = new FolderBackend(root, name, kind)
  if (fresh) await seedSamples(b.store)
  await b.start()
  setBackend(b)
  return b
}
