import { applyT, formatLength, obbCorners, type Scene, type Vec2 } from '@makeroom/engine'
import {
  type ReactNode,
  type PointerEvent as RPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { api } from '../api'
import { withoutFurniture } from './bare'
import { dropPoint, ghostScene, placingType } from './ghost'
import { addPicture } from './picture'
import { type EditorStore, useEditor } from './store'
import { colorOf } from './three-parts'
import { viewApi } from './view-api'

const INK = '#23282B'
const ACCENT = '#2F7F73'

export interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}

export interface PlanToolHandlers {
  /** Return true to take over the pointer from panning and selection. */
  down?: (p: Vec2, e: RPointerEvent<SVGSVGElement>, hitId: string | null) => boolean
  move?: (p: Vec2, e: RPointerEvent<SVGSVGElement>) => void
  up?: (p: Vec2, e: RPointerEvent<SVGSVGElement>) => void
  /** A part dragged in from the library. */
  drop?: (p: Vec2, type: string) => void
  /** Extra drawing on top of the plan (tool previews). Gets mm-per-pixel to size strokes and text. */
  overlay?: (k: number) => ReactNode
}

function poly(pts: Vec2[]): string {
  return pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
}

export function fitBox(scene: Scene, aspect: number, padding = 1.25): ViewBox {
  const b = scene.bounds
  const w0 = Math.max(b.w, 4000)
  const h0 = Math.max(b.d, 4000)
  const pad = padding
  let w = w0 * pad
  let h = h0 * pad
  if (w / h > aspect) h = w / aspect
  else w = h * aspect
  const cx = b.w ? b.x + b.w / 2 : 0
  const cy = b.d ? b.y + b.d / 2 : 0
  // A little more room at the top for the agent's name and the hint.
  return { x: cx - w / 2, y: cy - h / 2 - h * 0.04, w, h }
}

/** The plan drawing itself. Used on screen and for plan screenshots. */
export function PlanDrawing({
  scene,
  k,
  selected,
  many,
  problems,
  roomNames,
  dims = true,
}: {
  scene: Scene
  k: number
  selected: string | null
  /** Parts selected together. Each gets an outline. */
  many?: string[]
  problems: { at?: { from: Vec2; to: Vec2 }; kind: string }[]
  roomNames: boolean
  dims?: boolean
}) {
  const px = (n: number) => n * k
  const furniture = useMemo(
    () =>
      scene.solids
        .filter(
          (s) =>
            !s.wallId && scene.parts.get(s.nodeId)?.category !== 'room' && !scene.parts.get(s.nodeId)?.hidden,
        )
        .filter((s) => s.z < 2400)
        .sort((a, b) => a.z + a.h - (b.z + b.h)),
    [scene],
  )
  const sel = selected ? scene.parts.get(selected) : undefined
  const b = scene.bounds

  return (
    <g>
      {scene.images
        .filter((im) => !im.hidden && im.src)
        .map((im) => (
          <Picture key={im.id} im={im} />
        ))}
      {scene.rooms.map((r) => (
        <rect
          key={r.id}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.d}
          fill={colorOf(r.floor)}
          fillOpacity={0.38}
        />
      ))}
      {furniture.map((s, i) => {
        const stroke = {
          stroke: '#8D9493',
          strokeWidth: px(1),
          fill: '#FFFFFF',
          fillOpacity: s.material === 'glass' ? 0.3 : 0.78,
        }
        if (s.kind === 'box')
          return (
            <polygon
              key={i}
              points={poly(obbCorners({ cx: s.cx, cy: s.cy, w: s.w, d: s.d, rot: s.rot }))}
              {...stroke}
            />
          )
        if (s.kind === 'cylinder') return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} {...stroke} />
        return <polygon key={i} points={poly(s.points)} {...stroke} />
      })}
      {scene.walls.map((w) => {
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
        const t = { x: w.x1, y: w.y1, z: 0, rot: Math.atan2(w.y2 - w.y1, w.x2 - w.x1) }
        const th = w.kind === 'railing' ? Math.max(w.thickness, px(3)) : Math.max(w.thickness, px(4.5))
        const cuts = [...w.openings].sort((a, c) => a.offset - c.offset)
        const segs: [number, number][] = []
        let cur = -th / 2
        for (const o of cuts) {
          if (o.offset > cur) segs.push([cur, o.offset])
          cur = Math.max(cur, o.offset + o.width)
        }
        if (cur < len + th / 2) segs.push([cur, len + th / 2])
        const rect = (a: number, c: number, y0: number, y1: number): Vec2[] => [
          applyT(t, a, y0),
          applyT(t, c, y0),
          applyT(t, c, y1),
          applyT(t, a, y1),
        ]
        const hidden = scene.parts.get(w.id)?.hidden
        return (
          <g key={w.id} opacity={hidden ? 0.25 : 1}>
            {segs.map(([a, c], i) => (
              <polygon
                key={i}
                points={poly(rect(a, c, -th / 2, th / 2))}
                fill={w.kind === 'railing' ? '#8D9493' : INK}
              />
            ))}
            {cuts.map((o) => {
              if (o.type === 'window')
                return (
                  <g key={o.id}>
                    <polygon
                      points={poly(rect(o.offset, o.offset + o.width, -th / 2, th / 2))}
                      fill="#fff"
                      stroke={INK}
                      strokeWidth={px(1)}
                    />
                    <line
                      x1={applyT(t, o.offset, 0)[0]}
                      y1={applyT(t, o.offset, 0)[1]}
                      x2={applyT(t, o.offset + o.width, 0)[0]}
                      y2={applyT(t, o.offset + o.width, 0)[1]}
                      stroke={INK}
                      strokeWidth={px(1)}
                    />
                  </g>
                )
              if (o.type === 'door') {
                const side = o.swing === 'out' ? -1 : 1
                const hingeX = o.hinge === 'right' ? o.offset + o.width : o.offset
                const freeX = o.hinge === 'right' ? o.offset : o.offset + o.width
                const yEdge = (side * th) / 2
                const hinge = applyT(t, hingeX, yEdge)
                const tip = applyT(t, hingeX, yEdge + side * o.width)
                const free = applyT(t, freeX, yEdge)
                const sweep = (o.hinge === 'right') === side > 0 ? 0 : 1
                return (
                  <g key={o.id} fill="none" stroke="#586063" strokeWidth={px(1.1)}>
                    <line x1={hinge[0]} y1={hinge[1]} x2={tip[0]} y2={tip[1]} />
                    <path
                      d={`M ${free[0]} ${free[1]} A ${o.width} ${o.width} 0 0 ${sweep} ${tip[0]} ${tip[1]}`}
                    />
                  </g>
                )
              }
              return null
            })}
          </g>
        )
      })}
      {roomNames &&
        scene.rooms
          .filter((r) => r.label)
          .map((r) => ({ r, size: `${formatLength(r.w, scene.units)} × ${formatLength(r.d, scene.units)}` }))
          // Zoomed out, a small room has no space for its words. Leave out what doesn't fit rather than
          // let the names of neighboring rooms run into each other.
          .map(({ r, size }) => ({
            r,
            size,
            name: r.w / k >= r.name.length * 7.6 + 6 && r.d / k >= 18,
            dims: r.w / k >= size.length * 6.2 + 6 && r.d / k >= 40,
          }))
          .filter((l) => l.name)
          .map(({ r, size, dims: fits }) => (
            <g
              key={r.id}
              textAnchor="middle"
              paintOrder="stroke"
              stroke="#FBFAF6"
              strokeWidth={px(3.5)}
              strokeLinejoin="round"
            >
              <text x={r.x + r.w / 2} y={r.y + r.d / 2} fontSize={px(13)} fontWeight={600} fill={INK}>
                {r.name}
              </text>
              {fits && (
                <text x={r.x + r.w / 2} y={r.y + r.d / 2 + px(15)} fontSize={px(11.5)} fill="#3F474A">
                  {size}
                </text>
              )}
            </g>
          ))}
      {dims && b.w > 0 && (
        <g stroke="#586063" strokeWidth={px(1)} fill="#3F474A" fontSize={px(12)} textAnchor="middle">
          <line x1={b.x} y1={b.y - px(30)} x2={b.x + b.w} y2={b.y - px(30)} />
          <line x1={b.x} y1={b.y - px(35)} x2={b.x} y2={b.y - px(25)} />
          <line x1={b.x + b.w} y1={b.y - px(35)} x2={b.x + b.w} y2={b.y - px(25)} />
          <text x={b.x + b.w / 2} y={b.y - px(38)} stroke="none">
            {formatLength(b.w, scene.units)}
          </text>
          <line x1={b.x - px(30)} y1={b.y} x2={b.x - px(30)} y2={b.y + b.d} />
          <line x1={b.x - px(35)} y1={b.y} x2={b.x - px(25)} y2={b.y} />
          <line x1={b.x - px(35)} y1={b.y + b.d} x2={b.x - px(25)} y2={b.y + b.d} />
          <text transform={`translate(${b.x - px(38)} ${b.y + b.d / 2}) rotate(-90)`} stroke="none">
            {formatLength(b.d, scene.units)}
          </text>
        </g>
      )}
      {problems
        .filter((p) => p.at)
        .map((p, i) => {
          const { from, to } = p.at!
          const gap = Math.hypot(to[0] - from[0], to[1] - from[1])
          const mx = (from[0] + to[0]) / 2
          const my = (from[1] + to[1]) / 2
          const label = formatLength(gap, scene.units)
          const w = px(label.length * 7 + 16)
          return (
            <g key={i}>
              <line
                x1={from[0]}
                y1={from[1]}
                x2={to[0]}
                y2={to[1]}
                stroke="#C9862F"
                strokeWidth={px(2.4)}
                strokeDasharray={`${px(5)} ${px(3)}`}
              />
              <rect x={mx - w / 2} y={my - px(11)} width={w} height={px(22)} rx={px(6)} fill="#C9862F" />
              <text
                x={mx}
                y={my + px(4.5)}
                fontSize={px(12)}
                fontWeight={600}
                fill="#fff"
                textAnchor="middle"
              >
                {label}
              </text>
            </g>
          )
        })}
      {many?.map((id) => {
        const part = scene.parts.get(id)
        if (!part?.footprint || part.category === 'room' || part.category === 'group') return null
        return (
          <polygon
            key={id}
            points={poly(obbCorners(part.footprint))}
            fill={ACCENT}
            fillOpacity={0.08}
            stroke={ACCENT}
            strokeWidth={px(1.6)}
          />
        )
      })}
      {sel?.footprint && (
        <g>
          <polygon
            points={poly(obbCorners(sel.footprint))}
            fill={ACCENT}
            fillOpacity={0.08}
            stroke={ACCENT}
            strokeWidth={px(2)}
          />
          {obbCorners(sel.footprint).map(([x, y], i) => (
            <rect
              key={i}
              x={x - px(4)}
              y={y - px(4)}
              width={px(8)}
              height={px(8)}
              rx={px(1.5)}
              fill="#fff"
              stroke={ACCENT}
              strokeWidth={px(1.6)}
            />
          ))}
        </g>
      )}
    </g>
  )
}

/** Which part is under a plan point. Small, high things win over big, low ones. */
export function hitTest(scene: Scene, p: Vec2, k: number): string | null {
  const inside = (pts: Vec2[]) => {
    let c = false
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i]
      const [xj, yj] = pts[j]
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
    }
    return c
  }
  // Openings and walls first: they are thin.
  for (const w of scene.walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
    const t = { x: w.x1, y: w.y1, z: 0, rot: Math.atan2(w.y2 - w.y1, w.x2 - w.x1) }
    const dx = p[0] - w.x1
    const dy = p[1] - w.y1
    const along = dx * Math.cos(t.rot) + dy * Math.sin(t.rot)
    const across = -dx * Math.sin(t.rot) + dy * Math.cos(t.rot)
    const tol = Math.max(w.thickness / 2, 6 * k)
    if (along < -tol || along > len + tol || Math.abs(across) > tol) continue
    const o = w.openings.find((o) => along >= o.offset && along <= o.offset + o.width)
    return o?.id ?? w.id
  }
  const parts = [...scene.parts.values()].filter(
    (x) => x.footprint && x.category !== 'room' && x.category !== 'structure' && !x.hidden,
  )
  parts.sort((a, b) => a.footprint!.w * a.footprint!.d - b.footprint!.w * b.footprint!.d)
  for (const part of parts) {
    if (inside(obbCorners(part.footprint!))) {
      // Prefer the top-level piece the person thinks of, not a sub-part.
      let top = part
      while (top.parentId && scene.parts.get(top.parentId)?.category === 'group')
        top = scene.parts.get(top.parentId)!
      return top.id
    }
  }
  const room = [...scene.rooms]
    .reverse()
    .find((r) => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.d)
  if (room) return room.id
  const image = [...scene.images]
    .reverse()
    .find((im) => !im.hidden && p[0] >= im.x && p[0] <= im.x + im.w && p[1] >= im.y && p[1] <= im.y + im.d)
  return image?.id ?? null
}

const NO_PROBLEMS: never[] = []

export function PlanView({ store, tool }: { store: EditorStore; tool?: PlanToolHandlers }) {
  const base = useEditor(store, (s) => s.scene)
  const preview = useEditor(store, (s) => s.preview)
  const selected = useEditor(store, (s) => s.selected)
  const many = useEditor(store, (s) => s.many)
  const problems = useEditor(store, (s) => s.problems)
  const roomNames = useEditor(store, (s) => s.roomNames)
  const furniture = useEditor(store, (s) => s.furniture)
  // biome-ignore lint/correctness/useExhaustiveDependencies: preview drives the drag preview scene
  const scene = useMemo(() => {
    const all = store.previewScene()
    return all && !furniture ? withoutFurniture(all) : all
  }, [store, base, preview, furniture])
  const svgRef = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [vb, setVb] = useState<ViewBox | null>(null)
  const pan = useRef<{ x: number; y: number; vb: ViewBox; moved: boolean } | null>(null)

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 600 }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Fit once there is something to fit, including when an empty design gets its first part.
  const fittedEmpty = useRef(true)
  useEffect(() => {
    if (!scene || !size.w) return
    const hasContent = scene.bounds.w > 0
    // Not while the person is drawing: the view must not jump under their pointer.
    if (!vb || (fittedEmpty.current && hasContent && store.state.tool === 'select')) {
      setVb(fitBox(scene, size.w / size.h))
      fittedEmpty.current = !hasContent
    }
  }, [scene, size, vb, store])

  useEffect(() => {
    viewApi.planSvg = () => svgRef.current
    viewApi.fit = () => scene && setVb(fitBox(scene, size.w / size.h))
    viewApi.zoom = (f: number) =>
      setVb((v) =>
        v ? { x: v.x + (v.w - v.w / f) / 2, y: v.y + (v.h - v.h / f) / 2, w: v.w / f, h: v.h / f } : v,
      )
    viewApi.azimuth = () => 0
    viewApi.level = () =>
      scene ? fitBox(scene, size.w / size.h).w / (vb ?? fitBox(scene, size.w / size.h)).w : 1
    // The plan always has north at the top.
    viewApi.north = undefined
    // The plan turns parts with its own handle.
    viewApi.scale = undefined
    viewApi.focus = (spot) => {
      // Show the place with room around it, and never closer than a few steps across.
      const aspect = size.w / size.h
      const w = Math.max(spot.w * 2.4, spot.d * 2.4 * aspect, 4500)
      setVb({ x: spot.x + spot.w / 2 - w / 2, y: spot.y + spot.d / 2 - w / aspect / 2, w, h: w / aspect })
    }
    viewApi.pick = (clientX, clientY) => {
      const el = svgRef.current
      const v = vb ?? (scene ? fitBox(scene, size.w / size.h) : null)
      if (!el || !v || !scene) return null
      const r = el.getBoundingClientRect()
      const h = v.w * (size.h / size.w)
      const p: Vec2 = [v.x + ((clientX - r.left) / r.width) * v.w, v.y + ((clientY - r.top) / r.height) * h]
      return hitTest(scene, p, v.w / size.w)
    }
    viewApi.screen = (p) => {
      const el = svgRef.current
      const v = vb ?? (scene ? fitBox(scene, size.w / size.h) : null)
      if (!el || !v) return null
      const r = el.getBoundingClientRect()
      const h = v.w * (size.h / size.w)
      return [r.left + ((p[0] - v.x) / v.w) * r.width, r.top + ((p[1] - v.y) / h) * r.height]
    }
  })

  if (!scene) return null
  const box = vb ?? fitBox(scene, size.w / size.h)
  // Keep the aspect ratio of the element.
  const view = { ...box, h: box.w * (size.h / size.w) }
  const k = view.w / size.w

  const toPlan = (e: { clientX: number; clientY: number }): Vec2 => {
    const r = svgRef.current!.getBoundingClientRect()
    return [
      view.x + ((e.clientX - r.left) / r.width) * view.w,
      view.y + ((e.clientY - r.top) / r.height) * view.h,
    ]
  }

  /** While a part is being placed, keep track of where on the plan the pointer is. */
  const hoverAt = (p: Vec2) => {
    if (!scene || !placingType(store.state)) return
    const at = dropPoint(scene, p)
    const was = store.state.dropAt
    if (!was || was[0] !== at[0] || was[1] !== at[1]) store.set({ dropAt: at })
  }

  return (
    <svg
      ref={svgRef}
      className="plan-svg"
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      onPointerLeave={() => store.state.dropAt && store.set({ dropAt: null })}
      onDragLeave={() => store.state.dropAt && store.set({ dropAt: null })}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-makeroom-part')) hoverAt(toPlan(e))
        if (
          e.dataTransfer.types.includes('application/x-makeroom-part') ||
          e.dataTransfer.types.includes('Files')
        )
          e.preventDefault()
      }}
      onDrop={(e) => {
        const picture = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))
        if (picture) {
          e.preventDefault()
          void addPicture(store, picture, toPlan(e))
          return
        }
        const type = e.dataTransfer.getData('application/x-makeroom-part')
        store.set({ dragging: null, dropAt: null })
        if (type) {
          e.preventDefault()
          tool?.drop?.(toPlan(e), type)
        }
      }}
      onWheel={(e) => {
        const p = toPlan(e)
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 40 || e.deltaMode !== 0) {
          const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025))
          setVb({
            x: p[0] - (p[0] - view.x) / f,
            y: p[1] - (p[1] - view.y) / f,
            w: view.w / f,
            h: view.h / f,
          })
        } else setVb({ ...view, x: view.x + e.deltaX * k, y: view.y + e.deltaY * k })
      }}
      onPointerDown={(e) => {
        const p = toPlan(e)
        const hit = hitTest(scene, p, k)
        if (e.button === 0 && tool?.down?.(p, e, hit)) {
          ;(e.target as Element).setPointerCapture?.(e.pointerId)
          return
        }
        pan.current = { x: e.clientX, y: e.clientY, vb: view, moved: false }
        ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!pan.current) tool?.move?.(toPlan(e), e)
        hoverAt(toPlan(e))
        if (pan.current) {
          const dx = e.clientX - pan.current.x
          const dy = e.clientY - pan.current.y
          if (Math.abs(dx) + Math.abs(dy) > 3) pan.current.moved = true
          if (pan.current.moved)
            setVb({ ...pan.current.vb, x: pan.current.vb.x - dx * k, y: pan.current.vb.y - dy * k })
          return
        }
      }}
      onPointerUp={(e) => {
        if (pan.current) {
          if (!pan.current.moved) store.select(hitTest(scene, toPlan(e), k))
          pan.current = null
          return
        }
        tool?.up?.(toPlan(e), e)
      }}
    >
      <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#F4F2EC" />
      <PlanDrawing
        scene={scene}
        k={k}
        selected={selected}
        many={many}
        problems={furniture ? problems : NO_PROBLEMS}
        roomNames={roomNames}
      />
      <PlanGhost store={store} k={k} />
      {tool?.overlay?.(k)}
    </svg>
  )
}

/** A traced picture. It lives in the folder's assets, so the page asks for a URL to show it. */
function Picture({ im }: { im: Scene['images'][number] }) {
  const [href, setHref] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void api.asset(im.src).then((url) => live && setHref(url))
    return () => {
      live = false
    }
  }, [im.src])
  if (!href) return null
  return (
    <image
      href={href}
      x={im.x}
      y={im.y}
      width={im.w}
      height={im.d}
      opacity={im.opacity}
      preserveAspectRatio="none"
    />
  )
}

/** The part being placed, drawn under the pointer where it will land. */
function PlanGhost({ store, k }: { store: EditorStore; k: number }) {
  const type = useEditor(store, placingType)
  const at = useEditor(store, (s) => s.dropAt)
  const doc = useEditor(store, (s) => s.doc)
  const ghost = useMemo(() => (type && doc ? ghostScene(type, doc) : null), [type, doc])
  if (!ghost || !at) return null
  const b = ghost.bounds
  return (
    <g transform={`translate(${at[0]} ${at[1]})`} pointerEvents="none">
      <rect
        x={b.x + 5 * k}
        y={b.y + 7 * k}
        width={b.w}
        height={b.d}
        rx={3 * k}
        fill="#23282B"
        opacity={0.14}
      />
      <g opacity={0.75}>
        <PlanDrawing scene={ghost} k={k} selected={null} problems={[]} roomNames={false} dims={false} />
      </g>
      <rect
        x={b.x}
        y={b.y}
        width={b.w}
        height={b.d}
        fill="none"
        stroke="#2F7F73"
        strokeWidth={1.5 * k}
        strokeDasharray={`${5 * k} ${4 * k}`}
      />
    </g>
  )
}
