// The hub holds each open design in memory, applies every change, saves it and tells whoever listens.
// Hand edits and edits made to the file from outside (an agent, a text editor) go through the same path.
// It runs anywhere: in the browser tab over a picked folder, or in Node.

import { buildScene, type Scene } from './build.ts'
import {
  type CreateInput,
  cloneDoc,
  createNode,
  deleteNode,
  emptyDoc,
  type MakeRoomDoc,
  updateNode,
} from './doc.ts'
import { parseMakeRoom, serializeMakeRoom } from './markup.ts'
import type { Registry } from './types.ts'

/** Where designs are kept. */
export interface DesignStore {
  read(name: string): Promise<string>
  write(name: string, text: string): Promise<void>
}

export type Op =
  | { op: 'create'; input: CreateInput }
  | {
      op: 'update'
      id: string
      attrs: Record<string, string | number | boolean | null>
      parent?: string | null
      index?: number
    }
  | { op: 'delete'; id: string }
  | { op: 'replace'; doc: MakeRoomDoc }

export interface Origin {
  /** "person" for edits in the app, otherwise the agent's name. */
  who: string
  agent: boolean
  label?: string
}

interface HistoryEntry {
  before: MakeRoomDoc
  after: MakeRoomDoc
  origin: Origin
  time: number
  run?: number
}

export interface ActivityEntry {
  who: string
  text: string
  time: number
}

export interface OpenFile {
  name: string
  doc: MakeRoomDoc
  version: number
  undo: HistoryEntry[]
  redo: HistoryEntry[]
  lastWritten: string
  saveTimer?: ReturnType<typeof setTimeout>
  /** The write in progress, so the next one waits its turn. */
  saving?: Promise<void>
  /** Why the last write failed, until one works. */
  saveFailed?: string
  scene?: Scene
  activity: ActivityEntry[]
  /** Agents seen editing recently: name → last change time. */
  agents: Map<string, number>
  paused: boolean
  /** Agents the person stopped one at a time. */
  stopped: Set<string>
  runs: Map<string, { id: number; last: number; start: number }>
  error?: string
}

export type Listener = (file: string, msg: Record<string, unknown>) => void

const HISTORY_LIMIT = 300
const RUN_GAP_MS = 90_000
/** How long after its last action an agent still counts as on the design. */
const PRESENT_MS = 10 * 60_000

export class HubError extends Error {}

export class Hub {
  files = new Map<string, OpenFile>()
  listeners = new Set<Listener>()
  private runSeq = 0
  onFilesChanged?: () => void
  /** Who a change made to the file from outside is credited to. */
  fileEditor: Origin = { who: 'file', agent: false }

  constructor(
    public store: DesignStore,
    public registry: Registry,
  ) {}

  close(): void {
    for (const f of this.files.values()) if (f.saveTimer) clearTimeout(f.saveTimer)
  }

  /** Send to every open tab, whatever it shows. */
  emitAll(msg: Record<string, unknown>): void {
    for (const l of this.listeners) l('*', msg)
  }

  emit(file: string, msg: Record<string, unknown>): void {
    for (const l of this.listeners) l(file, msg)
  }

  async open(name: string): Promise<OpenFile> {
    const existing = this.files.get(name)
    if (existing) return existing
    const text = await this.store.read(name)
    let doc: MakeRoomDoc
    let error: string | undefined
    try {
      doc = parseMakeRoom(text)
    } catch (e) {
      doc = emptyDoc()
      error = (e as Error).message
    }
    const f: OpenFile = {
      name,
      doc,
      version: 1,
      undo: [],
      redo: [],
      lastWritten: text,
      activity: [],
      agents: new Map(),
      paused: false,
      stopped: new Set(),
      runs: new Map(),
      error,
    }
    this.files.set(name, f)
    return f
  }

  scene(f: OpenFile): Scene {
    f.scene ??= buildScene(f.doc, this.registry)
    return f.scene
  }

  /** Apply a batch of changes as one undo step. Returns the ids each create made. */
  async apply(name: string, ops: Op[], origin: Origin): Promise<{ created: string[][]; file: OpenFile }> {
    const f = await this.open(name)
    if (f.error) throw new HubError(`This file has a markup error, fix it first: ${f.error}`)
    if (origin.agent && (f.paused || f.stopped.has(origin.who)))
      throw new HubError('The person paused agent edits on this file. Ask them to resume.')
    const before = cloneDoc(f.doc)
    const work = cloneDoc(f.doc)
    const created: string[][] = []
    for (const op of ops) {
      if (op.op === 'create') created.push(createNode(work, op.input))
      else if (op.op === 'update') updateNode(work, op.id, op.attrs, { parent: op.parent, index: op.index })
      else if (op.op === 'delete') deleteNode(work, op.id)
      else if (op.op === 'replace') {
        work.root = structuredClone(op.doc.root)
        work.types = structuredClone(op.doc.types)
      }
    }
    f.doc = work
    this.record(f, before, origin)
    this.changed(f)
    if (origin.label) this.log(f, origin.who, origin.label)
    else if (origin.agent) this.emit(f.name, { t: 'activity', file: f.name, activity: this.activityView(f) })
    return { created, file: f }
  }

  /** Add one undo step, and track agent runs so "Undo all" knows where a run starts. */
  private record(f: OpenFile, before: MakeRoomDoc, origin: Origin): void {
    const entry: HistoryEntry = { before, after: cloneDoc(f.doc), origin, time: Date.now() }
    if (origin.agent) {
      const now = Date.now()
      let run = f.runs.get(origin.who)
      if (!run || now - run.last > RUN_GAP_MS) {
        run = { id: ++this.runSeq, last: now, start: now }
        f.runs.set(origin.who, run)
      }
      run.last = now
      entry.run = run.id
      f.agents.set(origin.who, now)
    } else {
      // A person's edit ends any agent run, so "undo all" never removes their work.
      f.runs.clear()
    }
    f.undo.push(entry)
    if (f.undo.length > HISTORY_LIMIT) f.undo.shift()
    f.redo = []
  }

  /** Note that an agent is on a design, before it has changed anything (it opened or looked at it). */
  seen(f: OpenFile, who: string): void {
    f.agents.set(who, Date.now())
    this.emit(f.name, { t: 'activity', file: f.name, activity: this.activityView(f) })
  }

  log(f: OpenFile, who: string, text: string): void {
    f.activity.push({ who, text, time: Date.now() })
    if (f.activity.length > 50) f.activity.shift()
    this.emit(f.name, { t: 'activity', file: f.name, activity: this.activityView(f) })
  }

  activityView(f: OpenFile) {
    const now = Date.now()
    return {
      entries: f.activity.slice(-6).reverse(),
      // Everyone who touched the design lately. Whoever shows them decides who counts as drawing right now.
      agents: [...f.agents]
        .filter(([, t]) => now - t < PRESENT_MS)
        .map(([name, t]) => ({
          name,
          last: t,
          paused: f.paused || f.stopped.has(name),
          ...this.runView(f, name),
        })),
      paused: f.paused,
      canUndoRun: [...f.runs.values()].length > 0,
    }
  }

  /**
   * Whether an agent's latest run can be undone, and how many changes by others sit on top of it.
   * History is a stack, so undoing the run takes those with it.
   */
  private runView(f: OpenFile, who: string): { canUndo: boolean; undoAlso: number } {
    const run = f.runs.get(who)
    const first = run ? f.undo.findIndex((e) => e.run === run.id) : -1
    if (first === -1) return { canUndo: false, undoAlso: 0 }
    return { canUndo: true, undoAlso: f.undo.slice(first).filter((e) => e.origin.who !== who).length }
  }

  private changed(f: OpenFile): void {
    f.version++
    f.scene = undefined
    this.emit(f.name, this.docMessage(f))
    this.scheduleSave(f)
  }

  docMessage(f: OpenFile): Record<string, unknown> {
    return {
      t: 'doc',
      file: f.name,
      version: f.version,
      doc: f.doc,
      error: f.error,
      canUndo: f.undo.length > 0,
      canRedo: f.redo.length > 0,
      saveFailed: f.saveFailed,
    }
  }

  private scheduleSave(f: OpenFile): void {
    if (f.saveTimer) clearTimeout(f.saveTimer)
    // A save that fails is reported to the window and tried again; it must never take the core down.
    f.saveTimer = setTimeout(() => void this.save(f).catch(() => {}), 120)
  }

  /**
   * Write the design to its file. One write at a time for each file, so two saves can't cross. The
   * file only counts as written once the write has worked: if it fails, the window is told, and the
   * design is tried again a little later with nothing lost.
   */
  async save(f: OpenFile): Promise<void> {
    if (f.saveTimer) clearTimeout(f.saveTimer)
    f.saveTimer = undefined
    // A file Make Room could not read is never written over. What is on disk is all there is of it.
    if (f.error) return
    const turn = (f.saving ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const text = serializeMakeRoom(f.doc)
        if (text === f.lastWritten) return
        // The watcher will see this write: say it is ours before it lands, and take that back if it fails.
        const was = f.lastWritten
        f.lastWritten = text
        try {
          await this.store.write(f.name, text)
        } catch (e) {
          f.lastWritten = was
          throw e
        }
        if (f.saveFailed) {
          f.saveFailed = undefined
          this.emit(f.name, { t: 'saved', file: f.name })
        }
        this.onFilesChanged?.()
      })
    f.saving = turn
    try {
      await turn
    } catch (e) {
      f.saveFailed = (e as Error).message
      this.emit(f.name, { t: 'save-failed', file: f.name, message: f.saveFailed })
      if (!f.saveTimer) f.saveTimer = setTimeout(() => void this.save(f).catch(() => {}), 3000)
      throw e
    }
  }

  async flush(): Promise<void> {
    await Promise.all([...this.files.values()].map((f) => this.save(f).catch(() => {})))
  }

  /** Someone edited the .makeroom file outside the app. Take their version. */
  async reloadFromDisk(name: string): Promise<void> {
    const f = this.files.get(name)
    if (!f) return
    let text: string
    try {
      text = await this.store.read(name)
    } catch {
      return
    }
    if (text === f.lastWritten) return
    f.lastWritten = text
    try {
      const doc = parseMakeRoom(text)
      const before = cloneDoc(f.doc)
      f.doc = doc
      f.error = undefined
      this.record(f, before, this.fileEditor)
    } catch (e) {
      f.error = (e as Error).message
    }
    f.version++
    f.scene = undefined
    this.emit(f.name, this.docMessage(f))
    if (this.fileEditor.agent)
      this.emit(f.name, { t: 'activity', file: f.name, activity: this.activityView(f) })
  }

  undo(name: string, opts: { agent?: string } = {}): boolean {
    const f = this.files.get(name)
    if (!f) return false
    let index = f.undo.length - 1
    if (opts.agent) {
      index = f.undo.findLastIndex((e) => e.origin.who === opts.agent)
      // Only undo an agent's change when nothing newer sits on top of it.
      if (index !== f.undo.length - 1) return false
    }
    const entry = f.undo[index]
    if (!entry) return false
    f.undo.splice(index, 1)
    f.doc = cloneDoc(entry.before)
    f.redo.push(entry)
    this.changed(f)
    return true
  }

  redo(name: string): boolean {
    const f = this.files.get(name)
    const entry = f?.redo.pop()
    if (!f || !entry) return false
    f.doc = cloneDoc(entry.after)
    f.undo.push(entry)
    this.changed(f)
    return true
  }

  /** Roll back everything an agent did in its latest run. */
  undoRun(name: string, agent?: string): number {
    const f = this.files.get(name)
    if (!f) return 0
    const runs = [...f.runs.entries()].filter(([who]) => !agent || who === agent)
    if (!runs.length) return 0
    const runIds = new Set(runs.map(([, r]) => r.id))
    const first = f.undo.findIndex((e) => e.run !== undefined && runIds.has(e.run))
    if (first === -1) return 0
    const removed = f.undo.length - first
    f.doc = cloneDoc(f.undo[first].before)
    f.undo = f.undo.slice(0, first)
    f.redo = []
    for (const [who] of runs) {
      f.runs.delete(who)
      f.agents.delete(who)
      f.stopped.delete(who)
    }
    // Runs whose changes went with it have nothing left to undo.
    for (const [who, r] of [...f.runs]) if (!f.undo.some((e) => e.run === r.id)) f.runs.delete(who)
    const whose = agent ? `${agent}'s` : "the agent's"
    this.log(f, 'person', `Undid ${whose} last run (${removed} change${removed === 1 ? '' : 's'})`)
    this.changed(f)
    return removed
  }

  /** Agents that changed any open file recently, newest first. */
  recentAgents(): { name: string; last: number; file: string }[] {
    const out: { name: string; last: number; file: string }[] = []
    for (const f of this.files.values())
      for (const [name, last] of f.agents) out.push({ name, last, file: f.name })
    for (const [name, last] of this.connectedAgents)
      if (!out.some((a) => a.name === name)) out.push({ name, last, file: '' })
    return out.sort((a, b) => b.last - a.last)
  }

  /** Agents that called any tool, even without editing yet. */
  connectedAgents = new Map<string, number>()

  /** Stop or resume agent edits on a design: one agent's, or everyone's when no agent is named. */
  setPaused(name: string, paused: boolean, agent?: string): void {
    const f = this.files.get(name)
    if (!f) return
    if (agent) {
      if (paused) f.stopped.add(agent)
      else f.stopped.delete(agent)
    } else {
      f.paused = paused
      if (!paused) f.stopped.clear()
    }
    this.emit(f.name, { t: 'activity', file: f.name, activity: this.activityView(f) })
  }

  async renamed(from: string, to: string): Promise<void> {
    const f = this.files.get(from)
    if (!f) return
    this.files.delete(from)
    f.name = to
    this.files.set(to, f)
  }

  forget(name: string): void {
    const f = this.files.get(name)
    if (f?.saveTimer) clearTimeout(f.saveTimer)
    this.files.delete(name)
  }
}
