// Where things are on the plan, for moving the view to them and for selecting them with a box.

import { obbCorners, type Scene, type Vec2 } from '@makeroom/engine'

export interface Spot {
  x: number
  y: number
  w: number
  d: number
}

/** The plan corners of one part: its footprint, or the line of a wall, or the piece of wall an opening takes. */
function corners(scene: Scene, id: string): Vec2[] {
  const part = scene.parts.get(id)
  if (part?.footprint) return obbCorners(part.footprint)
  const wall = scene.walls.find((w) => w.id === id)
  if (wall)
    return [
      [wall.x1, wall.y1],
      [wall.x2, wall.y2],
    ]
  for (const w of scene.walls) {
    const o = w.openings.find((o) => o.id === id)
    if (!o) continue
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1
    const ux = (w.x2 - w.x1) / len
    const uy = (w.y2 - w.y1) / len
    return [
      [w.x1 + ux * o.offset, w.y1 + uy * o.offset],
      [w.x1 + ux * (o.offset + o.width), w.y1 + uy * (o.offset + o.width)],
    ]
  }
  const room = scene.rooms.find((r) => r.id === id)
  if (room)
    return [
      [room.x, room.y],
      [room.x + room.w, room.y + room.d],
    ]
  return []
}

/** The plan rectangle that holds these parts, and a gap line if there is one. Null when there's nothing to show. */
export function spotOf(scene: Scene, ids: string[], at?: { from: Vec2; to: Vec2 }): Spot | null {
  const pts = ids.flatMap((id) => corners(scene, id))
  if (at) pts.push(at.from, at.to)
  if (!pts.length) return null
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, d: Math.max(...ys) - y }
}

/** The middle of a part on the plan, or null if it has no place. */
export function middleOf(scene: Scene, id: string): Vec2 | null {
  const s = spotOf(scene, [id])
  return s ? [s.x + s.w / 2, s.y + s.d / 2] : null
}
