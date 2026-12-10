import {
  applyT,
  findNode,
  formatLength,
  lengthAttr,
  MM,
  parseLength,
  type Scene,
  type Vec2,
} from '@makeroom/engine'
import {
  Box,
  BrickWall,
  DoorOpen,
  Grid2x2,
  type LucideIcon,
  MousePointer2,
  Redo2,
  Ruler,
  Undo2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { registry } from '../registry'
import { moveAttrs, moveManyAttrs, newPartInput, openingSpot, snapMove, snapWallPoint } from './editing'
import type { PlanToolHandlers } from './PlanView'
import { scaleAttrs } from './picture'
import { type EditorStore, type Tool, useEditor } from './store'

const ICONS: Record<string, LucideIcon> = {
  select: MousePointer2,
  wall: BrickWall,
  door: DoorOpen,
  window: Grid2x2,
  add: Box,
  measure: Ruler,
  undo: Undo2,
  redo: Redo2,
}

function Icon({ name }: { name: string }) {
  const Glyph = ICONS[name]
  return <Glyph size={16} strokeWidth={1.75} aria-hidden="true" />
}

const TOOLS: { id: Tool; label: string; key: string; plan?: boolean }[] = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'wall', label: 'Wall', key: 'W', plan: true },
  { id: 'door', label: 'Door', key: 'D', plan: true },
  { id: 'window', label: 'Window', key: 'N', plan: true },
  { id: 'add', label: 'Add part', key: 'P' },
  { id: 'measure', label: 'Measure', key: 'M', plan: true },
]

export function Toolbar({ store }: { store: EditorStore }) {
  const tool = useEditor(store, (s) => s.tool)
  const canUndo = useEditor(store, (s) => s.canUndo)
  const canRedo = useEditor(store, (s) => s.canRedo)
  return (
    <div className="toolbar">
      {TOOLS.map((t, i) => (
        <span key={t.id} style={{ display: 'contents' }}>
          {i === 5 && <span className="divider" />}
          <button
            type="button"
            className={tool === t.id ? 'on' : ''}
            title={`${t.label} (${t.key})`}
            onClick={() => {
              if (t.id === 'add')
                return store.set({ leftTab: 'parts', tool: store.state.adding ? 'add' : 'select' })
              store.set({ tool: t.id, ...(t.plan ? { view: 'plan' as const } : {}) })
            }}
          >
            <Icon name={t.id} />
            <span className="label">{t.label}</span>
          </button>
        </span>
      ))}
      <span className="divider" />
      <button type="button" title="Undo (⌘Z)" disabled={!canUndo} onClick={() => store.undo()}>
        <Icon name="undo" />
      </button>
      <button type="button" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={() => store.redo()}>
        <Icon name="redo" />
      </button>
    </div>
  )
}

/**
 * Where the turn handle of a selected part sits: a short stalk out of the middle of its back edge.
 * Only parts that can be turned get one.
 */
export function turnHandle(scene: Scene, id: string, k: number): { from: Vec2; at: Vec2 } | null {
  const part = scene.parts.get(id)
  const f = part?.footprint
  if (!part || !f || part.locked) return null
  if (['room', 'structure', 'reference', 'group'].includes(part.category)) return null
  if (registry.get(part.type)?.placement !== 'center') return null
  const t = { x: f.cx, y: f.cy, z: 0, rot: f.rot }
  return { from: applyT(t, 0, -f.d / 2), at: applyT(t, 0, -(f.d / 2 + 26 * k)) }
}

/**
 * The angle a turn lands on. One degree at a time with a gentle pull to the eight compass directions,
 * or steps of 15 with Shift.
 */
export function snapTurn(raw: number, shift: boolean): number {
  let deg: number
  if (shift) deg = Math.round(raw / 15) * 15
  else {
    deg = Math.round(raw)
    const near = Math.round(deg / 45) * 45
    if (Math.abs(deg - near) <= 3) deg = near
  }
  return ((deg % 360) + 360) % 360
}

interface Drag {
  id: string
  start: Vec2
  moved: boolean
  attrs: Record<string, string> | null
  /** Set when several parts are selected: the ones to move, and where they've got to. */
  many?: string[]
  all?: Record<string, Record<string, string>>
}

/** Pointer handling for the active tool in the Plan view. */
export function usePlanTool(store: EditorStore): PlanToolHandlers {
  const tool = useEditor(store, (s) => s.tool)
  const adding = useEditor(store, (s) => s.adding)
  const [cursor, setCursor] = useState<Vec2 | null>(null)
  const [wallStart, setWallStart] = useState<Vec2 | null>(null)
  const [typed, setTyped] = useState('')
  const [measure, setMeasure] = useState<{ a: Vec2; b: Vec2 | null } | null>(null)
  const drag = useRef<Drag | null>(null)
  /** A turn in progress: which part, where its center is, and the angles it started from. */
  const turn = useRef<{ id: string; c: Vec2; from: number; base: number; deg: number } | null>(null)
  const k = useRef(10)

  // Leaving a tool drops its half-done work.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the tool changes
  useEffect(() => {
    setWallStart(null)
    setTyped('')
    setMeasure(null)
  }, [tool])

  const scene = () => store.state.scene
  const units = () => store.state.scene?.units ?? 'ft'

  const addWall = async (a: Vec2, b: Vec2) => {
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 50) return
    const u = units()
    await store.ops([
      {
        op: 'create',
        input: {
          type: 'wall',
          attrs: {
            x1: lengthAttr(a[0], u),
            y1: lengthAttr(a[1], u),
            x2: lengthAttr(b[0], u),
            y2: lengthAttr(b[1], u),
          },
        },
      },
    ])
  }

  // Typing a length while drawing a wall: digits and units, Enter to place it.
  useEffect(() => {
    if (tool !== 'wall' || !wallStart) return
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.tagName === 'INPUT' || el.tagName === 'SELECT') return
      if (/^[0-9.'" ]$/.test(e.key) || /^[ftinm]$/i.test(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        setTyped((t) => t + e.key)
      } else if (e.key === 'Backspace' && typed) {
        e.preventDefault()
        e.stopPropagation()
        setTyped((t) => t.slice(0, -1))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        let mm: number
        try {
          mm = parseLength(typed, units())
        } catch {
          store.flash(`Can't read "${typed}" as a length. Try 12ft or 3.6m.`)
          return
        }
        const c = cursor ?? [wallStart[0] + 1, wallStart[1]]
        const ang = Math.atan2(c[1] - wallStart[1], c[0] - wallStart[0])
        const end: Vec2 = [wallStart[0] + Math.cos(ang) * mm, wallStart[1] + Math.sin(ang) * mm]
        void addWall(wallStart, end)
        setWallStart(end)
        setTyped('')
      } else if (e.key === 'Escape') {
        e.stopPropagation()
        setWallStart(null)
        setTyped('')
      }
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  })

  const openingWidth = tool === 'door' ? 3 * MM.ft : 4 * MM.ft

  return {
    down(p, e, hit) {
      const sc = scene()
      if (!sc) return false
      if (tool === 'select') {
        // The turn handle sits outside the part, so it's checked before anything under the pointer.
        const id = store.state.selected
        const h = id ? turnHandle(sc, id, k.current) : null
        if (id && h && Math.hypot(p[0] - h.at[0], p[1] - h.at[1]) < 10 * k.current) {
          const part = sc.parts.get(id)!
          const node = store.state.doc && findNode(store.state.doc, id)
          const base = Number(node?.attrs.rotate ?? 0) || 0
          turn.current = {
            id,
            c: [part.footprint!.cx, part.footprint!.cy],
            from: Math.atan2(p[1] - part.footprint!.cy, p[0] - part.footprint!.cx),
            base,
            deg: base,
          }
          return true
        }
        if (!hit) return false
        const part = sc.parts.get(hit)
        // With several parts selected, dragging any one of them moves them all.
        if (store.state.many.includes(hit)) {
          drag.current = { id: hit, start: p, moved: false, attrs: null, many: store.manyRoots() }
          return true
        }
        // Rooms only move once they are selected, so clicking a floor doesn't drag the whole room.
        if (part?.category === 'room' && store.state.selected !== hit) return false
        store.select(hit)
        drag.current = { id: hit, start: p, moved: false, attrs: null }
        return true
      }
      if (tool === 'wall') {
        const snapped = snapWallPoint(sc, wallStart, p, k.current, e.shiftKey).p
        if (!wallStart) setWallStart(snapped)
        else {
          void addWall(wallStart, snapped)
          setWallStart(snapped)
          setTyped('')
        }
        return true
      }
      if (tool === 'door' || tool === 'window') {
        const spot = openingSpot(sc, p, openingWidth, k.current)
        if (!spot) {
          store.flash(`Click on a wall to add a ${tool}.`)
          return true
        }
        const u = units()
        void store
          .ops([
            {
              op: 'create',
              input: {
                type: tool,
                parent: spot.wallId,
                attrs: { offset: lengthAttr(spot.offset, u), width: lengthAttr(openingWidth, u) },
              },
            },
          ])
          .then((ids) => ids[0]?.[0] && store.select(ids[0][0]))
        return true
      }
      if (tool === 'measure') {
        const q = snapWallPoint(sc, measure && !measure.b ? measure.a : null, p, k.current, e.shiftKey).p
        if (!measure || measure.b) setMeasure({ a: q, b: null })
        else setMeasure({ a: measure.a, b: q })
        return true
      }
      if (tool === 'scale') {
        const id = store.state.selected
        if (!id || sc.parts.get(id)?.category !== 'reference') {
          store.flash('Select the plan picture first.')
          return true
        }
        const line = store.state.scaleLine
        store.set({ scaleLine: !line || line.b ? { a: p, b: null } : { a: line.a, b: p } })
        return true
      }
      if (tool === 'add' && adding) {
        const input = newPartInput(sc, adding, p)
        void store.ops([{ op: 'create', input }]).then((ids) => {
          if (ids[0]?.[0]) store.select(ids[0][0])
        })
        store.set({ tool: 'select', adding: null, dropAt: null })
        return true
      }
      return false
    },
    move(p, e) {
      const sc = scene()
      if (!sc) return
      const t = turn.current
      if (t) {
        const swept = ((Math.atan2(p[1] - t.c[1], p[0] - t.c[0]) - t.from) * 180) / Math.PI
        t.deg = snapTurn(t.base + swept, e.shiftKey)
        store.set({ preview: { [t.id]: { rotate: String(t.deg) } } })
        return
      }
      const d = drag.current
      if (d && store.state.doc) {
        const dx = p[0] - d.start[0]
        const dy = p[1] - d.start[1]
        if (!d.moved && Math.hypot(dx, dy) < 4 * k.current) return
        d.moved = true
        if (d.many) {
          d.all = moveManyAttrs(store.state.doc, sc, d.many, dx, dy, e.shiftKey)
          store.set({ preview: d.all })
          return
        }
        const [sx, sy] = e.shiftKey ? [dx, dy] : snapMove(sc, d.id, dx, dy, k.current)
        d.attrs = moveAttrs(store.state.doc, sc, d.id, sx, sy)
        if (d.attrs) store.set({ preview: { [d.id]: d.attrs } })
        return
      }
      if (tool === 'wall' || tool === 'measure')
        setCursor(
          snapWallPoint(
            sc,
            tool === 'wall' ? wallStart : measure && !measure.b ? measure.a : null,
            p,
            k.current,
            e.shiftKey,
          ).p,
        )
      else setCursor(p)
    },
    up() {
      const t = turn.current
      if (t) {
        turn.current = null
        if (t.deg !== t.base)
          void store.update(t.id, { rotate: String(t.deg) }).then(() => store.set({ preview: null }))
        else store.set({ preview: null })
        return
      }
      const d = drag.current
      drag.current = null
      if (!d) return
      if (d.moved && d.all) {
        const all = d.all
        void store
          .ops(Object.entries(all).map(([id, attrs]) => ({ op: 'update', id, attrs })))
          .then(() => store.set({ preview: null }))
        return
      }
      if (d.moved && d.attrs) {
        const attrs = d.attrs
        void store.update(d.id, attrs).then(() => store.set({ preview: null }))
      }
    },
    drop(p, type) {
      const sc = scene()
      if (!sc) return
      void store
        .ops([{ op: 'create', input: newPartInput(sc, type, p) }])
        .then((ids) => ids[0]?.[0] && store.select(ids[0][0]))
    },
    overlay(kk) {
      k.current = kk
      const sc = scene()
      if (!sc) return null
      const u = sc.units
      const tag = (x: number, y: number, text: string, color = '#23282B') => {
        const w = kk * (text.length * 7 + 18)
        return (
          <g>
            <rect x={x - w / 2} y={y - kk * 12} width={w} height={kk * 24} rx={kk * 6} fill={color} />
            <text
              x={x}
              y={y + kk * 4.5}
              fontSize={kk * 12.5}
              fontWeight={600}
              fill="#fff"
              textAnchor="middle"
            >
              {text}
            </text>
          </g>
        )
      }
      if (tool === 'select') {
        // Draw on the scene with the turn applied, so the handle follows the part as it turns.
        const live = store.previewScene() ?? sc
        const id = store.state.selected
        const h = id ? turnHandle(live, id, kk) : null
        if (!h) return null
        const turning = turn.current?.id === id ? turn.current : null
        return (
          <g>
            <line
              x1={h.from[0]}
              y1={h.from[1]}
              x2={h.at[0]}
              y2={h.at[1]}
              stroke="#2F7F73"
              strokeWidth={kk * 1.5}
            />
            <circle
              cx={h.at[0]}
              cy={h.at[1]}
              r={kk * 6}
              fill="#fff"
              stroke="#2F7F73"
              strokeWidth={kk * 1.8}
              style={{ cursor: 'grab' }}
            >
              <title>Drag to turn. Hold Shift for 15° steps.</title>
            </circle>
            {turning && tag(h.at[0], h.at[1] - kk * 24, `${turning.deg}°`, '#2F7F73')}
          </g>
        )
      }
      if (tool === 'wall' && cursor) {
        const dot = (
          <circle
            cx={cursor[0]}
            cy={cursor[1]}
            r={kk * 6}
            fill="#fff"
            stroke={ACCENT}
            strokeWidth={kk * 2.2}
          />
        )
        if (!wallStart) return dot
        const L = Math.hypot(cursor[0] - wallStart[0], cursor[1] - wallStart[1])
        const mx = (wallStart[0] + cursor[0]) / 2
        const my = (wallStart[1] + cursor[1]) / 2
        return (
          <g>
            <line
              x1={wallStart[0]}
              y1={wallStart[1]}
              x2={cursor[0]}
              y2={cursor[1]}
              stroke={ACCENT}
              strokeWidth={Math.max(kk * 6, 115)}
              strokeLinecap="square"
              opacity={0.85}
            />
            <circle cx={wallStart[0]} cy={wallStart[1]} r={kk * 5} fill={ACCENT} />
            {dot}
            {tag(mx, my - kk * 22, typed ? `${typed}…` : formatLength(L, u))}
          </g>
        )
      }
      if ((tool === 'door' || tool === 'window') && cursor) {
        const spot = openingSpot(sc, cursor, openingWidth, kk)
        const w = spot && sc.walls.find((x) => x.id === spot.wallId)
        if (!spot || !w) return null
        const ux = (w.x2 - w.x1) / spot.len
        const uy = (w.y2 - w.y1) / spot.len
        const a: Vec2 = [w.x1 + ux * spot.offset, w.y1 + uy * spot.offset]
        const b: Vec2 = [a[0] + ux * openingWidth, a[1] + uy * openingWidth]
        return (
          <g>
            <line
              x1={a[0]}
              y1={a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke={ACCENT}
              strokeWidth={Math.max(w.thickness, kk * 6)}
              opacity={0.75}
            />
            {tag(
              (a[0] + b[0]) / 2,
              (a[1] + b[1]) / 2 - kk * 24,
              `${formatLength(spot.offset, u)} from the end`,
              ACCENT,
            )}
          </g>
        )
      }
      if (tool === 'scale' && store.state.scaleLine) {
        const { a } = store.state.scaleLine
        const b = store.state.scaleLine.b ?? cursor
        return (
          <g>
            {b && <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#C9862F" strokeWidth={kk * 2.5} />}
            <circle cx={a[0]} cy={a[1]} r={kk * 5} fill="#C9862F" stroke="#fff" strokeWidth={kk * 1.5} />
            {b && (
              <circle cx={b[0]} cy={b[1]} r={kk * 5} fill="#C9862F" stroke="#fff" strokeWidth={kk * 1.5} />
            )}
          </g>
        )
      }
      if (tool === 'measure' && measure) {
        const b = measure.b ?? cursor
        if (!b) return null
        const L = Math.hypot(b[0] - measure.a[0], b[1] - measure.a[1])
        return (
          <g>
            <line
              x1={measure.a[0]}
              y1={measure.a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke={ACCENT}
              strokeWidth={kk * 2}
              strokeDasharray={`${kk * 6} ${kk * 4}`}
            />
            <circle cx={measure.a[0]} cy={measure.a[1]} r={kk * 4} fill={ACCENT} />
            <circle cx={b[0]} cy={b[1]} r={kk * 4} fill={ACCENT} />
            {tag((measure.a[0] + b[0]) / 2, (measure.a[1] + b[1]) / 2 - kk * 18, formatLength(L, u), ACCENT)}
          </g>
        )
      }
      return null
    },
  }
}

const ACCENT = '#2F7F73'

const HINTS: Partial<Record<Tool, [string, string]>> = {
  wall: ['Click to start a wall, click again to end it', 'Type a length · Shift: no snapping · Esc to stop'],
  door: ['Click on a wall to add a door', 'Esc to stop'],
  window: ['Click on a wall to add a window', 'Esc to stop'],
  measure: ['Click two points to measure', 'Shift: no snapping'],
  add: ['Click where the part goes', 'Or drag it in from Parts'],
  scale: ['Click two points on the picture you know the distance between', 'Like the two ends of a wall'],
}

function ScaleInput({ store }: { store: EditorStore }) {
  const line = useEditor(store, (s) => s.scaleLine)
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  if (!line?.b) return null
  const apply = () => {
    const id = store.state.selected
    const units = store.state.scene?.units ?? 'ft'
    try {
      const real = parseLength(text, units)
      const attrs = id && scaleAttrs(store, id, line.a, line.b!, real)
      if (!attrs) return
      void store.update(id, attrs)
      store.set({ scaleLine: null, tool: 'select' })
      store.flash('Scale set. Now trace the walls with the Wall tool.')
    } catch {
      setBad(true)
    }
  }
  return (
    <div className="overlay hint">
      <span>Real distance between the points</span>
      <input
        className={`hint-input${bad ? ' bad' : ''}`}
        autoFocus
        placeholder="20ft"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setBad(false)
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') apply()
          if (e.key === 'Escape') store.set({ scaleLine: null })
        }}
      />
      <button type="button" className="hint-btn" onClick={apply}>
        Set scale
      </button>
    </div>
  )
}

export function ToolHint({ store }: { store: EditorStore }) {
  const tool = useEditor(store, (s) => s.tool)
  const adding = useEditor(store, (s) => s.adding)
  const line = useEditor(store, (s) => s.scaleLine)
  if (tool === 'scale' && line?.b) return <ScaleInput store={store} />
  const hint = HINTS[tool]
  if (!hint || (tool === 'add' && !adding)) return null
  return (
    <div className="overlay hint">
      <span>
        {tool === 'add' && adding
          ? `Click where the ${registry.get(adding)?.label.toLowerCase() ?? adding} goes`
          : hint[0]}
      </span>
      <span className="muted">{hint[1]}</span>
    </div>
  )
}
