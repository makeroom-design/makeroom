import { formatLength, type Scene } from '@makeroom/engine'
import { Minus, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { withoutFurniture } from './bare'
import { type EditorStore, useEditor } from './store'
import {
  ahead,
  type DoorLabel,
  doorways,
  EYE_MAX,
  EYE_MIN,
  roomAt,
  screens,
  sightline,
  walkApi,
  walker,
} from './walk'

const MAP_W = 196
const MAP_H = 130
/** A doorway name this close to the side of the canvas would be cut off. */
const EDGE = 80
/** Doorways further off than this aren't named: the label would be a speck. */
const NAME_WITHIN = 9000

/**
 * What sits over the walk view: the room you're in, a small plan showing where you stand and look, the
 * names of the rooms beyond each doorway, how to move, and your eye height.
 */
export function WalkOverlay({ store }: { store: EditorStore }) {
  const whole = useEditor(store, (s) => s.scene)
  const furniture = useEditor(store, (s) => s.furniture)
  const scene = useMemo(() => (whole && !furniture ? withoutFurniture(whole) : whole), [whole, furniture])
  const [eye, setEye] = useState(walker.eye)
  // What blocks the view depends on how high the eyes are.
  // biome-ignore lint/correctness/useExhaustiveDependencies: eye is the walker's eye height
  const all = useMemo(() => (scene ? screens(scene) : []), [scene, eye])
  const [room, setRoom] = useState<string | null>(null)
  const [doors, setDoors] = useState<DoorLabel[]>([])
  const dot = useRef<SVGGElement>(null)
  const labels = useRef(new Map<string, HTMLDivElement>())

  // Which room, and which doorways can be seen from here: a few times a second is plenty.
  useEffect(() => {
    if (!scene) return
    const look = () => {
      setRoom(roomAt(scene, walker.x, walker.y)?.id ?? null)
      setDoors(
        doorways(scene, walker).filter(
          (d) =>
            Math.hypot(d.x - walker.x, d.y - walker.y) < NAME_WITHIN &&
            sightline(all, walker.x, walker.y, d.x, d.y),
        ),
      )
    }
    look()
    const t = setInterval(look, 250)
    return () => clearInterval(t)
  }, [scene, all])

  const map = useMemo(() => {
    if (!scene) return null
    const b = scene.bounds
    const k = Math.min((MAP_W - 12) / Math.max(b.w, 1), (MAP_H - 12) / Math.max(b.d, 1))
    const ox = (MAP_W - b.w * k) / 2 - b.x * k
    const oy = (MAP_H - b.d * k) / 2 - b.y * k
    return { k, ox, oy }
  }, [scene])

  // The dot on the plan and the doorway names follow the walker every frame, without redrawing the panel.
  useEffect(() => {
    if (!map) return
    let raf = 0
    const tick = () => {
      const [ax, ay] = ahead(walker.yaw)
      const turn = (Math.atan2(ay, ax) * 180) / Math.PI + 90
      dot.current?.setAttribute(
        'transform',
        `translate(${walker.x * map.k + map.ox} ${walker.y * map.k + map.oy}) rotate(${turn})`,
      )
      for (const d of doors) {
        const el = labels.current.get(d.id)
        if (!el) continue
        const spot = walkApi.screen?.(d.x, d.y, d.z)
        const [w, h] = walkApi.size?.() ?? [0, 0]
        // A name half off the canvas, or under the small plan and the bar, reads as a glitch. Leave it out.
        const at =
          spot &&
          spot[0] > EDGE &&
          spot[0] < w - EDGE &&
          spot[1] > 40 &&
          spot[1] < h - 84 &&
          !(spot[0] < MAP_W + 130 && spot[1] > h - MAP_H - 150)
            ? spot
            : null
        el.style.display = at ? '' : 'none'
        if (at) el.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -50%)`
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [map, doors])

  if (!scene || !map) return null
  const here = scene.rooms.find((r) => r.id === room)
  const units = scene.units
  const lift = (by: number) => {
    walker.eye = Math.max(EYE_MIN, Math.min(EYE_MAX, walker.eye + by))
    setEye(walker.eye)
  }
  // Two inches or five centimeters a press, so the number stays a round one.
  const notch = units === 'ft' ? 50.8 : 50

  return (
    <>
      <div className="overlay walk-room">
        <div>
          <strong>{here ? here.name : 'Outside the rooms'}</strong>
          {here && (
            <span>
              {formatLength(here.w, units)} × {formatLength(here.d, units)} · ceiling{' '}
              {formatLength(scene.ceiling, units)}
            </span>
          )}
        </div>
      </div>
      <div className="walk-doors">
        {doors.map((d) => (
          <div
            key={d.id}
            className="walk-door"
            ref={(el) => {
              if (el) labels.current.set(d.id, el)
              else labels.current.delete(d.id)
            }}
          >
            {d.name}
          </div>
        ))}
      </div>
      <div className="overlay walk-bar">
        <div className="walk-map">
          <MiniPlan scene={scene} map={map} room={room} dot={dot} />
          <span>You are here. Click the plan to stand there.</span>
        </div>
        <div className="walk-hints">
          <span>
            <b>Click the floor</b> to walk
          </span>
          <i />
          <span>
            <b>Drag</b> to look
          </span>
          <i />
          <span>
            <b>Arrow keys</b> to step
          </span>
        </div>
        <div className="walk-eye">
          <span>Eye</span>
          <button type="button" aria-label="Lower" onClick={() => lift(-notch)} disabled={eye <= EYE_MIN}>
            <Minus size={14} />
          </button>
          <strong>{formatLength(eye, units)}</strong>
          <button type="button" aria-label="Higher" onClick={() => lift(notch)} disabled={eye >= EYE_MAX}>
            <Plus size={14} />
          </button>
        </div>
      </div>
    </>
  )
}

function MiniPlan({
  scene,
  map,
  room,
  dot,
}: {
  scene: Scene
  map: { k: number; ox: number; oy: number }
  room: string | null
  dot: React.RefObject<SVGGElement | null>
}) {
  const { k, ox, oy } = map
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a map to click on; the arrow keys do the same job
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
    <svg
      width={MAP_W}
      height={MAP_H}
      viewBox={`0 0 ${MAP_W} ${MAP_H}`}
      role="img"
      aria-label="Plan of the design, with where you are standing"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        walkApi.jump?.((e.clientX - box.left - ox) / k, (e.clientY - box.top - oy) / k)
      }}
    >
      {scene.rooms.map((r) => (
        <rect
          key={r.id}
          x={r.x * k + ox}
          y={r.y * k + oy}
          width={r.w * k}
          height={r.d * k}
          className={r.id === room ? 'here' : ''}
        />
      ))}
      {scene.walls
        .filter((w) => w.kind === 'wall')
        .map((w) => (
          <line
            key={w.id}
            x1={w.x1 * k + ox}
            y1={w.y1 * k + oy}
            x2={w.x2 * k + ox}
            y2={w.y2 * k + oy}
            strokeWidth={Math.max(1.5, w.thickness * k)}
          />
        ))}
      <g ref={dot}>
        <path d="M0 0 L-17 -30 A34 34 0 0 1 17 -30 Z" className="cone" />
        <circle r="4.5" />
      </g>
    </svg>
  )
}
