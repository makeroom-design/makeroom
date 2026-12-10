// Walking through a design at eye height: where the walker is, and what stops them.
// Everything here is on the plan, in mm. Plan (x, y) is three's (X, Z).

import type { Scene, WorldSolid } from '@makeroom/engine'

/** How wide a person is, as a circle on the plan. */
export const BODY = 220
/** Anything standing between shin and head height is in the way. Rugs and ceiling lamps are not. */
const SHIN = 300
const HEAD = 1800
/** Eye height to start with: 5 ft 3 in. */
export const EYE = 1600
export const EYE_MIN = 900
export const EYE_MAX = 2100
/** Walking and turning speeds: mm and radians a second. */
export const PACE = 1900
export const GLIDE = 3200
export const TURN = 1.7

export interface Walker {
  x: number
  y: number
  /** Which way they face, turning left as it grows. 0 looks toward smaller y (north on the plan). */
  yaw: number
  /** Looking up (positive) or down. */
  pitch: number
  eye: number
}

/** The walker, shared by the view that draws from their eyes and the panels around it. */
export const walker: Walker = { x: 0, y: 0, yaw: 0, pitch: 0, eye: EYE }

/** What the panels can ask of the walk view while it's on screen. */
export const walkApi: {
  /** Go and stand at a place, facing a way if given. */
  jump?: (x: number, y: number, yaw?: number) => void
  /** Walk in a straight line to a place, stopping at whatever is in the way. */
  walkTo?: (x: number, y: number) => void
  /** Where a point in the design (plan x, y and height, mm) is on the canvas, if it's in view. */
  screen?: (x: number, y: number, z: number) => [number, number] | null
  /** How big the canvas is, in the same pixels. */
  size?: () => [number, number]
} = {}

/** The way the walker faces, and the way to their right, as plan directions. */
export const ahead = (yaw: number): [number, number] => [-Math.sin(yaw), -Math.cos(yaw)]
export const beside = (yaw: number): [number, number] => [Math.cos(yaw), -Math.sin(yaw)]
/** The facing that looks from one plan point toward another. */
export const facing = (fromX: number, fromY: number, toX: number, toY: number) =>
  Math.atan2(-(toX - fromX), -(toY - fromY))

export type Blocker =
  | { kind: 'box'; cx: number; cy: number; hw: number; hd: number; cos: number; sin: number; reach: number }
  | { kind: 'round'; cx: number; cy: number; r: number }
  | { kind: 'shape'; points: [number, number][]; minX: number; minY: number; maxX: number; maxY: number }

/**
 * Everything a walker can't pass: walls up to their doorways, and furniture. Door leaves don't count,
 * so an open door never shuts a doorway; nor does anything wholly below the shin or above the head.
 */
export function blockers(scene: Scene, low = SHIN, high = HEAD): Blocker[] {
  const out: Blocker[] = []
  const doors = new Set<string>()
  for (const w of scene.walls) for (const o of w.openings) if (o.type === 'door') doors.add(o.id)
  for (const s of scene.solids as WorldSolid[]) {
    if (s.z >= high || s.z + s.h <= low) continue
    if (doors.has(s.nodeId)) continue
    if (s.kind === 'box') {
      out.push({
        kind: 'box',
        cx: s.cx,
        cy: s.cy,
        hw: s.w / 2,
        hd: s.d / 2,
        cos: Math.cos(s.rot),
        sin: Math.sin(s.rot),
        reach: Math.hypot(s.w, s.d) / 2,
      })
    } else if (s.kind === 'cylinder') out.push({ kind: 'round', cx: s.cx, cy: s.cy, r: s.r })
    else {
      const xs = s.points.map((p) => p[0])
      const ys = s.points.map((p) => p[1])
      out.push({
        kind: 'shape',
        points: s.points,
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys),
      })
    }
  }
  return out
}

function segmentDistance(px: number, py: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)) : 0
  return Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t)
}

function inside(px: number, py: number, pts: [number, number][]): boolean {
  let hit = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** Can a body of this width stand here? */
export function clear(all: Blocker[], x: number, y: number, body = BODY): boolean {
  for (const b of all) {
    if (b.kind === 'round') {
      if (Math.hypot(x - b.cx, y - b.cy) < b.r + body) return false
    } else if (b.kind === 'box') {
      const dx = x - b.cx
      const dy = y - b.cy
      if (Math.abs(dx) > b.reach + body || Math.abs(dy) > b.reach + body) continue
      // The point as the box sees it, with the box square to the axes.
      const lx = Math.abs(dx * b.cos + dy * b.sin) - b.hw
      const ly = Math.abs(-dx * b.sin + dy * b.cos) - b.hd
      if (lx < body && ly < body && (lx <= 0 || ly <= 0 || Math.hypot(lx, ly) < body)) return false
    } else {
      if (x < b.minX - body || x > b.maxX + body || y < b.minY - body || y > b.maxY + body) continue
      if (inside(x, y, b.points)) return false
      for (let i = 0, j = b.points.length - 1; i < b.points.length; j = i++)
        if (segmentDistance(x, y, b.points[j], b.points[i]) < body) return false
    }
  }
  return true
}

/**
 * Take a step. If something is in the way the walker slides along it, the way a person brushes past a
 * wall, and stays put only when there's nowhere to slide.
 */
export function step(all: Blocker[], x: number, y: number, dx: number, dy: number): [number, number] {
  // Short hops, so a quick move can't jump a thin wall.
  const hops = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 60))
  const hx = dx / hops
  const hy = dy / hops
  for (let i = 0; i < hops; i++) {
    if (clear(all, x + hx, y + hy)) {
      x += hx
      y += hy
    } else if (hx && clear(all, x + hx, y)) x += hx
    else if (hy && clear(all, x, y + hy)) y += hy
    else break
  }
  return [x, y]
}

/** What hides things from a walker: only what stands as high as their eyes. A bed doesn't; a wall does. */
export const screens = (scene: Scene) => blockers(scene, walker.eye - 60, walker.eye + 60)

/** Is the straight line between two plan points free of everything in the list? */
export function sightline(all: Blocker[], ax: number, ay: number, bx: number, by: number): boolean {
  const hops = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 120))
  for (let i = 1; i < hops; i++)
    if (!clear(all, ax + ((bx - ax) * i) / hops, ay + ((by - ay) * i) / hops, 10)) return false
  return true
}

/** The nearest place to a point where a walker can stand, looking outward in widening rings. */
export function standNear(all: Blocker[], x: number, y: number): [number, number] {
  if (clear(all, x, y)) return [x, y]
  for (let r = 150; r <= 6000; r += 150)
    for (let a = 0; a < 16; a++) {
      const px = x + Math.cos((a / 16) * Math.PI * 2) * r
      const py = y + Math.sin((a / 16) * Math.PI * 2) * r
      if (clear(all, px, py)) return [px, py]
    }
  return [x, y]
}

export function roomAt(scene: Scene, x: number, y: number) {
  return scene.rooms.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.d) ?? null
}

/**
 * Where a walk begins: in the room that is selected, else the biggest one, else the middle of the
 * design. The walker faces down the long side of the room, so they see as much of it as they can.
 */
export function startSpot(scene: Scene, selected: string | null): { x: number; y: number; yaw: number } {
  const all = blockers(scene)
  let room = scene.rooms.find((r) => r.id === selected)
  if (!room && selected) {
    const at = scene.parts.get(selected)?.footprint
    if (at) room = roomAt(scene, at.cx, at.cy) ?? undefined
  }
  if (!room) room = [...scene.rooms].sort((a, b) => b.area - a.area)[0]
  if (!room) {
    const b = scene.bounds
    const [x, y] = standNear(all, b.x + b.w / 2, b.y + b.d / 2)
    return { x, y, yaw: 0 }
  }
  const open = openView(all, room)
  if (open) return open
  // Stand a little in from one short end and look toward the other.
  const wide = room.w >= room.d
  const cx = room.x + room.w / 2
  const cy = room.y + room.d / 2
  const back = Math.min((wide ? room.w : room.d) * 0.32, 2400)
  const [x, y] = standNear(all, wide ? cx - back : cx, wide ? cy : cy + back)
  return { x, y, yaw: facing(x, y, cx + (wide ? back : 0), cy - (wide ? 0 : back)) }
}

type Rect = { x: number; y: number; w: number; d: number }

/**
 * How far a walker could go from a point in a direction before something stops them or they leave the
 * room. A view out through a doorway doesn't count as open floor.
 */
function freeRun(all: Blocker[], room: Rect, x: number, y: number, dx: number, dy: number): number {
  for (let far = 200; ; far += 200) {
    const px = x + dx * far
    const py = y + dy * far
    const inside = px > room.x && px < room.x + room.w && py > room.y && py < room.y + room.d
    if (!inside || !clear(all, px, py, 60)) return far - 200
  }
}

/**
 * The place in a room with the most open floor ahead of it, and the way to face to see that. A walk
 * that begins nose to a wardrobe tells you nothing; one that begins looking down the room does.
 */
function openView(all: Blocker[], room: Rect): { x: number; y: number; yaw: number } | null {
  const inset = Math.min(600, room.w / 4, room.d / 4)
  const cx = room.x + room.w / 2
  const cy = room.y + room.d / 2
  let best: { x: number; y: number; yaw: number } | null = null
  let most = 0
  const N = 6
  const WAYS = 16
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const x = room.x + inset + ((room.w - inset * 2) * i) / N
      const y = room.y + inset + ((room.d - inset * 2) * j) / N
      // Room to stand without brushing anything.
      if (!clear(all, x, y, BODY + 120)) continue
      const runs: number[] = []
      for (let a = 0; a < WAYS; a++)
        runs.push(
          freeRun(all, room, x, y, Math.cos((a / WAYS) * Math.PI * 2), Math.sin((a / WAYS) * Math.PI * 2)),
        )
      for (let a = 0; a < WAYS; a++) {
        const dx = Math.cos((a / WAYS) * Math.PI * 2)
        const dy = Math.sin((a / WAYS) * Math.PI * 2)
        // Open floor straight ahead counts most, and to either side of it nearly as much: a wide view
        // beats a long corridor between two cupboards. Looking into the room breaks ties.
        const wide = runs[a] + 0.6 * (runs[(a + 1) % WAYS] + runs[(a + WAYS - 1) % WAYS])
        const inward = (dx * (cx - x) + dy * (cy - y)) / (Math.hypot(cx - x, cy - y) || 1)
        const score = wide + inward * 600
        if (runs[a] >= 1200 && score > most) {
          most = score
          best = { x, y, yaw: facing(0, 0, dx, dy) }
        }
      }
    }
  return best
}

export interface DoorLabel {
  id: string
  /** The middle of the doorway on the plan, and how high its label sits. */
  x: number
  y: number
  z: number
  name: string
}

/** For each doorway, the room on the far side from the walker, to name it from where they stand. */
export function doorways(scene: Scene, from: { x: number; y: number }): DoorLabel[] {
  const out: DoorLabel[] = []
  const here = roomAt(scene, from.x, from.y)
  for (const w of scene.walls) {
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1
    const ux = (w.x2 - w.x1) / len
    const uy = (w.y2 - w.y1) / len
    for (const o of w.openings) {
      if (o.type === 'window') continue
      const mx = w.x1 + ux * (o.offset + o.width / 2)
      const my = w.y1 + uy * (o.offset + o.width / 2)
      const reach = w.thickness / 2 + 350
      const a = roomAt(scene, mx - uy * reach, my + ux * reach)
      const b = roomAt(scene, mx + uy * reach, my - ux * reach)
      const beyond = a && a.id !== here?.id ? a : b && b.id !== here?.id ? b : null
      if (!beyond || (a?.id !== here?.id && b?.id !== here?.id)) continue
      out.push({ id: o.id, x: mx, y: my, z: Math.min(o.height, 2100) * 0.62, name: beyond.name })
    }
  }
  return out
}

/** A light in the walk view: where it sits (plan x, y and height, mm) and how strong it is. */
export interface Glow {
  id: string
  x: number
  y: number
  z: number
  /** 1 is an ordinary window or lamp. */
  power: number
  /** How far the light carries, mm. */
  reach: number
}

/** The most windows that give light. Each one costs a little on every frame. */
const MOST_WINDOWS = 14
const MOST_LAMPS = 8

/**
 * Daylight spilling in: one soft light at the inside face of each window, on the side that has a room.
 * Sitting in the face of the wall, it lights the room and leaves the wall around the window in shade,
 * the way a real window does. A bigger window gives more. A window between two rooms gives none.
 */
export function windowGlows(scene: Scene): Glow[] {
  const out: Glow[] = []
  for (const w of scene.walls) {
    if (w.kind !== 'wall') continue
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1
    const ux = (w.x2 - w.x1) / len
    const uy = (w.y2 - w.y1) / len
    for (const o of w.openings) {
      if (o.type !== 'window') continue
      const mx = w.x1 + ux * (o.offset + o.width / 2)
      const my = w.y1 + uy * (o.offset + o.width / 2)
      const reach = w.thickness / 2 + 350
      const a = roomAt(scene, mx - uy * reach, my + ux * reach)
      const b = roomAt(scene, mx + uy * reach, my - ux * reach)
      if (!a === !b) continue
      const side = a ? 1 : -1
      const room = (a ?? b) as NonNullable<typeof a>
      const inward = w.thickness / 2 + 30
      const area = (o.width * o.height) / 1e6
      out.push({
        id: o.id,
        x: mx - uy * inward * side,
        y: my + ux * inward * side,
        z: o.sill + o.height * 0.55,
        power: Math.max(0.5, Math.min(2.2, area / 1.6)),
        // Enough to cross its own room, not enough to light the one behind the far wall.
        reach: Math.max(2500, Math.min(6500, Math.max(room.w, room.d))),
      })
    }
  }
  return out.sort((p, q) => q.power - p.power).slice(0, MOST_WINDOWS)
}

/** Floor lamps and pendants, each a warm light where its shade is. */
export function lampGlows(scene: Scene): Glow[] {
  const out: Glow[] = []
  for (const p of scene.parts.values()) {
    if (p.hidden || !p.footprint) continue
    if (p.type === 'lamp')
      out.push({ id: p.id, x: p.footprint.cx, y: p.footprint.cy, z: p.z1 - 120, power: 1, reach: 4200 })
    else if (p.type === 'pendant')
      out.push({ id: p.id, x: p.footprint.cx, y: p.footprint.cy, z: p.z0 - 80, power: 1.3, reach: 4800 })
  }
  return out.slice(0, MOST_LAMPS)
}

/**
 * A place to stand to see something: a few steps back from it, with a clear line to it if there is one,
 * and of those the nearest to where the walker already is. Faces the thing.
 */
export function viewSpot(
  all: Blocker[],
  spot: { x: number; y: number; w: number; d: number },
  near: { x: number; y: number },
): { x: number; y: number; yaw: number } {
  const cx = spot.x + spot.w / 2
  const cy = spot.y + spot.d / 2
  const back = Math.hypot(spot.w, spot.d) / 2 + 1500
  let best: [number, number] = standNear(all, cx, cy)
  let bestGap = Number.POSITIVE_INFINITY
  for (let a = 0; a < 16; a++) {
    const px = cx + Math.cos((a / 16) * Math.PI * 2) * back
    const py = cy + Math.sin((a / 16) * Math.PI * 2) * back
    const [sx, sy] = standNear(all, px, py)
    const gap = Math.hypot(sx - near.x, sy - near.y) + (sightline(all, sx, sy, cx, cy) ? 0 : 1e6)
    if (gap < bestGap) {
      bestGap = gap
      best = [sx, sy]
    }
  }
  return { x: best[0], y: best[1], yaw: facing(best[0], best[1], cx, cy) }
}

/** One run of skirting board: its middle on the plan, how long it is, and which way it runs. */
export interface Skirt {
  x: number
  y: number
  len: number
  rot: number
}

/** How far the board stands off the wall, and how thick it is. */
const SKIRT_DEEP = 14

/**
 * Skirting along the foot of every wall face that looks into a room, broken at doors and openings.
 * A small thing, but it is what makes a wall meet a floor the way a real one does.
 */
export function skirtings(scene: Scene): Skirt[] {
  const out: Skirt[] = []
  for (const w of scene.walls) {
    if (w.kind !== 'wall') continue
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
    if (len < 200) continue
    const ux = (w.x2 - w.x1) / len
    const uy = (w.y2 - w.y1) / len
    // Where the wall is open to the floor: doors and openings, and windows that start at the floor.
    const gaps = w.openings
      .filter((o) => o.type !== 'window' || o.sill < 120)
      .map((o) => [o.offset, o.offset + o.width] as [number, number])
      .sort((a, b) => a[0] - b[0])
    const runs: [number, number][] = []
    let from = 0
    for (const [a, b] of gaps) {
      if (a > from + 60) runs.push([from, a])
      from = Math.max(from, b)
    }
    if (len > from + 60) runs.push([from, len])
    for (const side of [1, -1])
      for (const [a, b] of runs) {
        const mid = (a + b) / 2
        const mx = w.x1 + ux * mid
        const my = w.y1 + uy * mid
        const off = w.thickness / 2
        // Only where there is a room to see it from.
        if (!roomAt(scene, mx - uy * (off + 300) * side, my + ux * (off + 300) * side)) continue
        out.push({
          x: mx - uy * (off + SKIRT_DEEP / 2) * side,
          y: my + ux * (off + SKIRT_DEEP / 2) * side,
          len: b - a,
          rot: Math.atan2(uy, ux),
        })
      }
  }
  return out
}

/** Everything the walk view's light and ceilings are built from. Plain data, so it can go in a file. */
export function walkWorld(scene: Scene) {
  return {
    skirts: skirtings(scene),
    bounds: scene.bounds,
    ceiling: scene.ceiling,
    rooms: scene.rooms.map((r) => ({ x: r.x, y: r.y, w: r.w, d: r.d })),
    windows: windowGlows(scene),
    lamps: lampGlows(scene),
  }
}

const COMPASS: Record<string, number> = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 }

/** Which way a facing looks, in words: north is the top of the plan. */
export function compass(yaw: number): string {
  const names = ['north', 'north-west', 'west', 'south-west', 'south', 'south-east', 'east', 'north-east']
  const turn = ((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
  return names[Math.round(turn / (Math.PI / 4)) % 8]
}

/**
 * Where to take a picture from inside, from what was asked for: a room to stand in, a point to stand
 * at, and a thing or compass direction to look toward. All are optional; with none, it's the biggest
 * room, looking down its length.
 */
export function shotSpot(
  scene: Scene,
  ask: { room?: string; x?: number; y?: number; toward?: string; eye?: number },
): { x: number; y: number; yaw: number; eye: number; room: string | null } {
  const all = blockers(scene)
  const named = (name: string) => {
    const want = name.trim().toLowerCase()
    return scene.rooms.find((r) => r.id === name) ?? scene.rooms.find((r) => r.name.toLowerCase() === want)
  }
  let fixed: number | undefined
  let target: { x: number; y: number; w: number; d: number } | undefined
  if (ask.toward) {
    const way = COMPASS[ask.toward.trim().toLowerCase()]
    const room = named(ask.toward)
    const at = scene.parts.get(ask.toward)?.footprint
    if (way !== undefined) fixed = way
    else if (room) target = room
    else if (at) target = { x: at.cx - at.w / 2, y: at.cy - at.d / 2, w: at.w, d: at.d }
    else
      throw new Error(
        `toward is north, east, south, west, or the id of a part or room. Nothing here is "${ask.toward}".`,
      )
  }
  let room: ReturnType<typeof named>
  if (ask.room) {
    room = named(ask.room)
    if (!room)
      throw new Error(
        `No room called "${ask.room}". The rooms are: ${scene.rooms.map((r) => r.name).join(', ') || 'none yet'}.`,
      )
  }
  let x: number
  let y: number
  let yaw: number
  if (ask.x !== undefined && ask.y !== undefined) {
    ;[x, y] = standNear(all, ask.x, ask.y)
    const here = roomAt(scene, x, y)
    const cx = here ? here.x + here.w / 2 : x
    const cy = here ? here.y + here.d / 2 : y
    yaw = Math.hypot(cx - x, cy - y) > 200 ? facing(x, y, cx, cy) : 0
  } else if (room || !target) {
    ;({ x, y, yaw } = startSpot(scene, room?.id ?? null))
  } else {
    ;({ x, y, yaw } = viewSpot(all, target, startSpot(scene, null)))
  }
  if (target) yaw = facing(x, y, target.x + target.w / 2, target.y + target.d / 2)
  if (fixed !== undefined) yaw = fixed
  const eye = Math.max(EYE_MIN, Math.min(EYE_MAX, ask.eye ?? EYE))
  return { x, y, yaw, eye, room: roomAt(scene, x, y)?.name ?? null }
}
