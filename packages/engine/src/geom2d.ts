// Plan-view geometry: oriented rectangles (footprints), overlap and distance.
// Plan coordinates: x to the right, y down. Rotation in radians, clockwise on screen.

export type Vec2 = [number, number]

export interface Transform {
  x: number
  y: number
  z: number
  rot: number
}

export const IDENTITY: Transform = { x: 0, y: 0, z: 0, rot: 0 }

export function applyT(t: Transform, px: number, py: number): Vec2 {
  const c = Math.cos(t.rot)
  const s = Math.sin(t.rot)
  return [t.x + px * c - py * s, t.y + px * s + py * c]
}

export function compose(parent: Transform, child: Transform): Transform {
  const [x, y] = applyT(parent, child.x, child.y)
  return { x, y, z: parent.z + child.z, rot: parent.rot + child.rot }
}

export function invertPoint(t: Transform, wx: number, wy: number): Vec2 {
  const dx = wx - t.x
  const dy = wy - t.y
  const c = Math.cos(-t.rot)
  const s = Math.sin(-t.rot)
  return [dx * c - dy * s, dx * s + dy * c]
}

/** Oriented rectangle: center, size along its own axes, rotation. */
export interface OBB {
  cx: number
  cy: number
  w: number
  d: number
  rot: number
}

export function obbCorners(b: OBB): Vec2[] {
  const t = { x: b.cx, y: b.cy, z: 0, rot: b.rot }
  const hw = b.w / 2
  const hd = b.d / 2
  return [applyT(t, -hw, -hd), applyT(t, hw, -hd), applyT(t, hw, hd), applyT(t, -hw, hd)]
}

export function polyArea(pts: Vec2[]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    a += x1 * y2 - x2 * y1
  }
  return Math.abs(a) / 2
}

function project(pts: Vec2[], ax: Vec2): [number, number] {
  let lo = Number.POSITIVE_INFINITY
  let hi = Number.NEGATIVE_INFINITY
  for (const [x, y] of pts) {
    const v = x * ax[0] + y * ax[1]
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  return [lo, hi]
}

function axes(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    const len = Math.hypot(x2 - x1, y2 - y1) || 1
    out.push([-(y2 - y1) / len, (x2 - x1) / len])
  }
  return out
}

/** How deep two convex polygons overlap (0 when they only touch or are apart). */
export function overlapDepth(a: Vec2[], b: Vec2[]): number {
  let min = Number.POSITIVE_INFINITY
  for (const ax of [...axes(a), ...axes(b)]) {
    const [a0, a1] = project(a, ax)
    const [b0, b1] = project(b, ax)
    const o = Math.min(a1, b1) - Math.max(a0, b0)
    if (o <= 0) return 0
    if (o < min) min = o
  }
  return min
}

function segPointDist(p: Vec2, a: Vec2, b: Vec2): [number, Vec2] {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  const q: Vec2 = [a[0] + t * dx, a[1] + t * dy]
  return [Math.hypot(p[0] - q[0], p[1] - q[1]), q]
}

/** Shortest gap between two convex polygons, with the two closest points. 0 if they overlap. */
export function polyDistance(a: Vec2[], b: Vec2[]): { dist: number; from: Vec2; to: Vec2 } {
  if (overlapDepth(a, b) > 0) return { dist: 0, from: a[0], to: a[0] }
  let best = { dist: Number.POSITIVE_INFINITY, from: a[0], to: b[0] }
  const edges = (pts: Vec2[]) => pts.map((p, i) => [p, pts[(i + 1) % pts.length]] as [Vec2, Vec2])
  for (const p of a)
    for (const [s, e] of edges(b)) {
      const [d, q] = segPointDist(p, s, e)
      if (d < best.dist) best = { dist: d, from: p, to: q }
    }
  for (const p of b)
    for (const [s, e] of edges(a)) {
      const [d, q] = segPointDist(p, s, e)
      if (d < best.dist) best = { dist: d, from: q, to: p }
    }
  return best
}

export function pointInPoly(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** How far a polygon sticks out of an axis-aligned rectangle. */
export function outsideBy(pts: Vec2[], x: number, y: number, w: number, d: number): number {
  let worst = 0
  for (const [px, py] of pts) {
    worst = Math.max(worst, x - px, px - (x + w), y - py, py - (y + d))
  }
  return worst
}

export interface AABB3 {
  x: number
  y: number
  z: number
  w: number
  d: number
  h: number
}

/** a minus b for axis-aligned boxes. Returns up to six boxes. */
export function subtractBox(a: AABB3, b: AABB3): AABB3[] {
  const ax1 = a.x + a.w
  const ay1 = a.y + a.d
  const az1 = a.z + a.h
  const bx0 = Math.max(a.x, b.x)
  const by0 = Math.max(a.y, b.y)
  const bz0 = Math.max(a.z, b.z)
  const bx1 = Math.min(ax1, b.x + b.w)
  const by1 = Math.min(ay1, b.y + b.d)
  const bz1 = Math.min(az1, b.z + b.h)
  if (bx0 >= bx1 || by0 >= by1 || bz0 >= bz1) return [a]
  const out: AABB3[] = []
  const eps = 0.01
  const push = (x: number, y: number, z: number, w: number, d: number, h: number) => {
    if (w > eps && d > eps && h > eps) out.push({ x, y, z, w, d, h })
  }
  push(a.x, a.y, a.z, bx0 - a.x, a.d, a.h)
  push(bx1, a.y, a.z, ax1 - bx1, a.d, a.h)
  push(bx0, a.y, a.z, bx1 - bx0, by0 - a.y, a.h)
  push(bx0, by1, a.z, bx1 - bx0, ay1 - by1, a.h)
  push(bx0, by0, a.z, bx1 - bx0, by1 - by0, bz0 - a.z)
  push(bx0, by0, bz1, bx1 - bx0, by1 - by0, az1 - bz1)
  return out
}
