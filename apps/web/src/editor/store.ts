// Editor state for one open design. The server owns the design; this holds what the person is doing with it.

import {
  buildScene,
  cloneDoc,
  findNode,
  type MakeRoomDoc,
  type MakeRoomNode,
  type Problem,
  runChecks,
  type Scene,
  updateNode,
  type Vec2,
} from '@makeroom/engine'
import { useSyncExternalStore } from 'react'
import { registry } from '../registry'
import { type Activity, type DocState, sync } from '../sync'

export type View = '3d' | 'plan' | 'walk'
export type Tool = 'select' | 'wall' | 'door' | 'window' | 'measure' | 'add' | 'scale'
/** How walls between the camera and the room are shown. clear: full height but see-through. */
export type CutMode = 'clear' | 'front' | 'all' | 'none'

export interface EditorState {
  name: string
  doc: MakeRoomDoc | null
  version: number
  error?: string
  canUndo: boolean
  canRedo: boolean
  scene: Scene | null
  problems: Problem[]
  selected: string | null
  /** Every part selected together, when it's more than one (Select all). Empty otherwise. */
  many: string[]
  hover: string | null
  view: View
  tool: Tool
  /** Part type picked in the library, for the Add part tool. */
  adding: string | null
  /** Part type being dragged in from the library. */
  dragging: string | null
  /** Where the part being placed would land, under the pointer. */
  dropAt: Vec2 | null
  cut: CutMode
  roomNames: boolean
  /** Whether the views draw furniture and decor. Off shows the rooms on their own. */
  furniture: boolean
  /** Whether the walk view darkens corners and the floor under things. Looks real; costs some speed. */
  soft: boolean
  activity: Activity
  connected: boolean
  saving: boolean
  /** The part that was just put down, so the 3D view can settle it onto the floor. */
  landed: { id: string; at: number } | null
  /** Attribute overrides shown while dragging, before the change is sent. */
  preview: Record<string, Record<string, string>> | null
  leftTab: 'layers' | 'parts'
  expanded: Set<string>
  flash: string | null
  exportOpen: boolean
  /** The two points of the scale tool, on a plan picture. */
  scaleLine: { a: Vec2; b: Vec2 | null } | null
  /** Set when the design can't be opened at all. */
  missing: string | null
  /** Why the last change could not be written to the file, until a write works. */
  saveFailed: string | null
}

const emptyActivity: Activity = { entries: [], agents: [], paused: false, canUndoRun: false }

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export class EditorStore {
  state: EditorState
  private listeners = new Set<() => void>()
  private pendingDocs = 0

  constructor(name: string) {
    this.state = {
      name,
      doc: null,
      version: 0,
      canUndo: false,
      canRedo: false,
      scene: null,
      problems: [],
      selected: null,
      many: [],
      hover: null,
      // A design opens from outside; walking starts when the person asks for it.
      view: read<View>('makeroom.view', '3d') === 'plan' ? 'plan' : '3d',
      tool: 'select',
      adding: null,
      cut: read<CutMode>('makeroom.cut', 'clear'),
      roomNames: read('makeroom.roomNames', true),
      furniture: read('makeroom.furniture', true),
      soft: read('makeroom.soft', true),
      activity: emptyActivity,
      connected: true,
      saving: false,
      preview: null,
      leftTab: 'layers',
      expanded: new Set(),
      flash: null,
      exportOpen: false,
      scaleLine: null,
      dragging: null,
      dropAt: null,
      landed: null,
      missing: null,
      saveFailed: null,
    }
  }

  /** Listen to the server. Returns the cleanup, so React effects can attach and detach. */
  connect(): () => void {
    sync.open(this.state.name)
    const off = sync.on((m) => {
      if (m.t === 'doc' && m.file === this.state.name) this.setDoc(m as DocState)
      if (m.t === 'missing' && m.file === this.state.name) this.set({ missing: m.message })
      if (m.t === 'activity' && m.file === this.state.name) this.set({ activity: m.activity })
      if (m.t === 'connection') this.set({ connected: m.connected })
      if (m.t === 'save-failed' && m.file === this.state.name) {
        // Say it once, then keep the header honest until a write works.
        if (!this.state.saveFailed)
          this.flash(`Make Room could not save ${this.state.name}: ${m.message}. It will keep trying.`)
        this.set({ saveFailed: m.message })
      }
      if (m.t === 'saved' && m.file === this.state.name) this.set({ saveFailed: null })
      if (m.t === 'folder-error') this.flash(`Make Room can't read the folder: ${m.message}`)
      if (m.t === 'error' && !m.reqId) this.flash(m.message)
    })
    return off
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getState = () => this.state

  set(patch: Partial<EditorState>) {
    this.state = { ...this.state, ...patch }
    if ('view' in patch) write('makeroom.view', this.state.view)
    if ('cut' in patch) write('makeroom.cut', this.state.cut)
    if ('roomNames' in patch) write('makeroom.roomNames', this.state.roomNames)
    if ('furniture' in patch) write('makeroom.furniture', this.state.furniture)
    if ('soft' in patch) write('makeroom.soft', this.state.soft)
    for (const l of this.listeners) l()
  }

  private setDoc(m: DocState) {
    if (!this.state.doc) performance.mark('makeroom:doc')
    const scene = buildScene(m.doc, registry)
    const selected = this.state.selected && findNode(m.doc, this.state.selected) ? this.state.selected : null
    const many = this.state.many.filter((id) => findNode(m.doc, id))
    this.set({
      doc: m.doc,
      version: m.version,
      error: m.error,
      saveFailed: m.saveFailed ?? null,
      canUndo: m.canUndo,
      canRedo: m.canRedo,
      scene,
      problems: runChecks(scene),
      selected,
      many: many.length > 1 ? many : [],
      saving: this.pendingDocs > 0,
    })
  }

  /** The design with drag previews applied, for drawing. */
  previewScene(): Scene | null {
    const { doc, preview, scene } = this.state
    if (!doc || !preview) return scene
    const d = cloneDoc(doc)
    for (const [id, attrs] of Object.entries(preview)) if (findNode(d, id)) updateNode(d, id, attrs)
    return buildScene(d, registry)
  }

  async ops(ops: unknown[]): Promise<string[][]> {
    this.pendingDocs++
    this.set({ saving: true })
    try {
      return await sync.ops(ops)
    } catch (e) {
      this.flash((e as Error).message)
      return []
    } finally {
      this.pendingDocs--
      this.set({ saving: this.pendingDocs > 0 })
    }
  }

  update(id: string, attrs: Record<string, string | number | boolean | null>) {
    return this.ops([{ op: 'update', id, attrs }])
  }

  /** Select every part in the design that isn't locked or hidden. */
  selectAll() {
    const doc = this.state.doc
    if (!doc) return
    const ids: string[] = []
    const walk = (n: MakeRoomNode) => {
      for (const c of n.children) {
        if (c.attrs.locked === 'true' || c.attrs.hidden === 'true') continue
        ids.push(c.id)
        walk(c)
      }
    }
    walk(doc.root)
    if (ids.length === 1) return this.select(ids[0])
    this.set({ selected: null, many: ids })
  }

  /** Select these parts together. One part is a normal selection; none clears it. */
  selectMany(ids: string[]) {
    const unique = [...new Set(ids)]
    if (unique.length <= 1) return this.select(unique[0] ?? null)
    this.set({ selected: null, many: unique })
  }

  /** Add a part to the selection, or take it out if it's already there (Shift-click). */
  toggle(id: string) {
    const now = this.state.many.length ? this.state.many : this.state.selected ? [this.state.selected] : []
    this.selectMany(now.includes(id) ? now.filter((x) => x !== id) : [...now, id])
  }

  /** Select a new part and let the 3D view set it down. */
  placed(id: string) {
    this.select(id)
    // A part put down while furniture is off would land out of sight, so bring furniture back.
    const kind = this.state.scene?.parts.get(id)?.category
    if (!this.state.furniture && (kind === 'furniture' || kind === 'decor')) this.set({ furniture: true })
    this.set({ landed: { id, at: performance.now() } })
  }

  /** The selected parts that aren't inside another selected part. Moving or deleting these covers the rest. */
  manyRoots(): string[] {
    const doc = this.state.doc
    const picked = new Set(this.state.many)
    if (!doc || !picked.size) return []
    const out: string[] = []
    const walk = (n: MakeRoomNode) => {
      for (const c of n.children) {
        if (picked.has(c.id)) out.push(c.id)
        else walk(c)
      }
    }
    walk(doc.root)
    return out
  }

  select(id: string | null) {
    if (id === this.state.selected && !this.state.many.length) return
    const expanded = new Set(this.state.expanded)
    if (id && this.state.doc) {
      // Open the layers that lead to the selection.
      const walkTo = (n: MakeRoomNode, path: string[]): string[] | null => {
        if (n.id === id) return path
        for (const c of n.children) {
          const r = walkTo(c, [...path, n.id])
          if (r) return r
        }
        return null
      }
      for (const p of walkTo(this.state.doc.root, []) ?? []) expanded.add(p)
    }
    this.set({ selected: id, many: [], expanded })
  }

  flash(message: string) {
    this.set({ flash: message })
    setTimeout(() => {
      if (this.state.flash === message) this.set({ flash: null })
    }, 4000)
  }

  undo() {
    sync.send({ t: 'undo' })
  }

  /** Stop or resume one agent's edits on this design. */
  pause(paused: boolean, agent: string) {
    sync.send({ t: 'pause', paused, agent })
  }

  /** Undo everything one agent did in its latest run. */
  undoRun(agent: string) {
    sync.send({ t: 'undo-run', agent })
  }

  redo() {
    sync.send({ t: 'redo' })
  }
}

export function useEditor<T>(store: EditorStore, pick: (s: EditorState) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(store.getState()))
}
