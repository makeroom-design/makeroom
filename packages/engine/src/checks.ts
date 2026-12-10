// Design checks that people and agents both see: overlaps, parts outside rooms, blocked doors, narrow walkways.

import type { BuiltPart, Scene } from './build.ts'
import { applyT, obbCorners, outsideBy, overlapDepth, polyDistance, type Vec2 } from './geom2d.ts'
import { formatLength, MM } from './units.ts'

export interface Problem {
  kind: 'overlap' | 'outside' | 'door' | 'walkway' | 'wall' | 'setting'
  level: 'warning' | 'error'
  message: string
  /** The same thing in two parts, for lists: what's wrong, then by how much. */
  title?: string
  detail?: string
  ids: string[]
  /** Where to draw it: a gap line or a point, in design coordinates. */
  at?: { from: Vec2; to: Vec2 }
}

export const WALKWAY_MIN = 3 * MM.ft
/** Pieces closer than this are meant to be together (a sofa and its coffee table), not a walkway. */
const TOGETHER = 18 * MM.in
const SLACK = 1 * MM.in

const placed = (p: BuiltPart) =>
  p.footprint &&
  !p.hidden &&
  (p.category === 'furniture' || p.category === 'fixture' || p.category === 'decor' || p.category === 'shape')

function zOverlap(a: BuiltPart, b: BuiltPart): boolean {
  return Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 10
}

/** True when b sits inside a (a lamp on a table, a part inside a group). */
function nested(scene: Scene, a: BuiltPart, b: BuiltPart): boolean {
  const isAncestor = (anc: string, id: string) => {
    let p = scene.parts.get(id)
    while (p?.parentId) {
      if (p.parentId === anc) return true
      p = scene.parts.get(p.parentId)
    }
    return false
  }
  return isAncestor(a.id, b.id) || isAncestor(b.id, a.id)
}

/** Anything this low is lying on the floor, and a door clears it. */
const FLAT = 25

export function runChecks(scene: Scene, only?: string[]): Problem[] {
  const u = scene.units
  const out: Problem[] = []
  for (const e of scene.errors)
    out.push({
      kind: 'setting',
      level: 'error',
      message: `${scene.parts.get(e.id)?.name ?? e.id}: ${e.message}`,
      ids: [e.id],
    })
  const items = [...scene.parts.values()].filter(placed)
  const corners = new Map(items.map((p) => [p.id, obbCorners(p.footprint!)]))
  const rooms = new Map(scene.rooms.map((r) => [r.id, r]))

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]
      const b = items[j]
      if (nested(scene, a, b) || !zOverlap(a, b)) continue
      const depth = overlapDepth(corners.get(a.id)!, corners.get(b.id)!)
      if (depth > SLACK) {
        out.push({
          kind: 'overlap',
          level: 'warning',
          message: `${a.name} overlaps ${b.name} by ${formatLength(depth, u)}`,
          title: `${a.name} overlaps ${b.name}`,
          detail: `By ${formatLength(depth, u)}`,
          ids: [a.id, b.id],
        })
        continue
      }
      if (a.walkway && b.walkway && a.roomId && a.roomId === b.roomId) {
        const gap = polyDistance(corners.get(a.id)!, corners.get(b.id)!)
        if (gap.dist >= TOGETHER && gap.dist < WALKWAY_MIN - SLACK) {
          out.push({
            kind: 'walkway',
            level: 'warning',
            message: `${formatLength(gap.dist, u)} between ${a.name} and ${b.name}. Walkways need ${formatLength(WALKWAY_MIN, u)}.`,
            title: `Tight walkway between ${a.name} and ${b.name}`,
            detail: `${formatLength(gap.dist, u)} wide. Walkways need ${formatLength(WALKWAY_MIN, u)}.`,
            ids: [a.id, b.id],
            at: { from: gap.from, to: gap.to },
          })
        }
      }
    }
  }

  for (const p of items) {
    const room = p.roomId ? rooms.get(p.roomId) : undefined
    if (!room) continue
    // A room can be several rectangles with the same name: the part only has to be inside one of them per corner.
    const areas = scene.rooms.filter(
      (r) => r.id === room.id || (r.name === room.name && room.name !== 'Room'),
    )
    let by = 0
    for (const c of corners.get(p.id)!) {
      const best = Math.min(...areas.map((r) => outsideBy([c], r.x, r.y, r.w, r.d)))
      by = Math.max(by, best)
    }
    if (by > SLACK)
      out.push({
        kind: 'outside',
        level: 'warning',
        message: `${p.name} sticks out of ${room.name} by ${formatLength(by, u)}`,
        title: `${p.name} is outside ${room.name}`,
        detail: `By ${formatLength(by, u)}`,
        ids: [p.id, room.id],
      })
  }

  for (const w of scene.walls) {
    if (w.kind !== 'wall') continue
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
    const t = { x: w.x1, y: w.y1, z: 0, rot: Math.atan2(w.y2 - w.y1, w.x2 - w.x1) }
    const wallPoly: Vec2[] = [
      applyT(t, 0, -w.thickness / 2),
      applyT(t, len, -w.thickness / 2),
      applyT(t, len, w.thickness / 2),
      applyT(t, 0, w.thickness / 2),
    ]
    const wallName = scene.parts.get(w.id)?.name ?? 'Wall'
    for (const p of items) {
      if (p.z0 > w.height) continue
      const depth = overlapDepth(wallPoly, corners.get(p.id)!)
      if (depth > SLACK)
        out.push({
          kind: 'wall',
          level: 'warning',
          message: `${p.name} goes into ${wallName} by ${formatLength(depth, u)}`,
          title: `${p.name} goes into ${wallName === 'Wall' ? 'a wall' : wallName}`,
          detail: `By ${formatLength(depth, u)}`,
          ids: [p.id, w.id],
        })
    }
    for (const o of w.openings) {
      if (o.offset + o.width > len + SLACK || o.offset < -SLACK)
        out.push({
          kind: 'setting',
          level: 'error',
          message: `${scene.parts.get(o.id)?.name ?? o.type} doesn't fit in ${wallName}`,
          ids: [o.id],
        })
      if (o.type !== 'door') continue
      const side = o.swing === 'out' ? -1 : 1
      const y0 = side > 0 ? w.thickness / 2 : -w.thickness / 2 - o.width
      const swing: Vec2[] = [
        applyT(t, o.offset, y0),
        applyT(t, o.offset + o.width, y0),
        applyT(t, o.offset + o.width, y0 + o.width),
        applyT(t, o.offset, y0 + o.width),
      ]
      for (const p of items) {
        if (p.z0 > o.height) continue
        // A door swings over what lies flat on the floor: a rug is not in its way.
        if (p.z1 <= FLAT) continue
        if (overlapDepth(swing, corners.get(p.id)!) > SLACK * 2)
          out.push({
            kind: 'door',
            level: 'warning',
            message: `${scene.parts.get(o.id)?.name ?? 'Door'} can't open fully. ${p.name} is in the way.`,
            title: `${scene.parts.get(o.id)?.name ?? 'Door'} can't open fully`,
            detail: `${p.name} is in the way.`,
            ids: [o.id, p.id],
          })
      }
    }
  }
  if (only?.length) {
    const want = new Set(only)
    return out.filter((p) => p.ids.some((id) => want.has(id)))
  }
  return out
}
