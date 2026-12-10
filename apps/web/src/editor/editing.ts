// Hand-editing math shared by the Plan and 3D views: moving parts, snapping, placing new ones.

import {
  type CreateInput,
  findNode,
  lengthAttr,
  type MakeRoomDoc,
  type MakeRoomNode,
  MM,
  obbCorners,
  parseLength,
  registryFor,
  type Scene,
  type Units,
  type Vec2,
} from '@makeroom/engine'
import { registry } from '../registry'

export const grid = (units: Units) => (units === 'ft' ? MM.in : 10)
const snapTo = (v: number, step: number) => Math.round(v / step) * step

const len = (_doc: MakeRoomDoc, raw: string | undefined, units: Units) => (raw ? parseLength(raw, units) : 0)

/** The rotation of the space a part's x and y are measured in. */
function parentRot(scene: Scene, id: string): number {
  const parentId = scene.parts.get(id)?.parentId
  return parentId ? (scene.parts.get(parentId)?.transform.rot ?? 0) : 0
}

/** New attributes for moving a part by (dx, dy) in design space. */
export function moveAttrs(
  doc: MakeRoomDoc,
  scene: Scene,
  id: string,
  dx: number,
  dy: number,
): Record<string, string> | null {
  const node = findNode(doc, id)
  const type = node ? registry.get(node.type) : undefined
  if (!node || node.attrs.locked === 'true') return null
  const units = scene.units
  const r = -parentRot(scene, id)
  const lx = dx * Math.cos(r) - dy * Math.sin(r)
  const ly = dx * Math.sin(r) + dy * Math.cos(r)
  const a = node.attrs
  const placement = type?.placement ?? 'center'
  if (placement === 'center' || placement === 'room')
    return {
      x: lengthAttr(len(doc, a.x, units) + lx, units),
      y: lengthAttr(len(doc, a.y, units) + ly, units),
    }
  if (placement === 'wall')
    return {
      x1: lengthAttr(len(doc, a.x1, units) + lx, units),
      y1: lengthAttr(len(doc, a.y1, units) + ly, units),
      x2: lengthAttr(len(doc, a.x2, units) + lx, units),
      y2: lengthAttr(len(doc, a.y2, units) + ly, units),
    }
  if (placement === 'in-wall') {
    const wall = scene.walls.find((w) => w.openings.some((o) => o.id === id))
    const o = wall?.openings.find((o) => o.id === id)
    if (!wall || !o) return null
    const wl = Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1) || 1
    const along = (dx * (wall.x2 - wall.x1) + dy * (wall.y2 - wall.y1)) / wl
    const offset = Math.max(0, Math.min(wl - o.width, snapTo(o.offset + along, grid(units))))
    return { offset: lengthAttr(offset, units) }
  }
  return null
}

/** Nudge a move so the part's edges land flush on nearby wall faces, else on the grid. */
export function snapMove(scene: Scene, id: string, dx: number, dy: number, pxToMm: number): [number, number] {
  const part = scene.parts.get(id)
  if (!part?.footprint || part.category === 'room' || part.category === 'structure') {
    const g = grid(scene.units)
    return [snapTo(dx, g), snapTo(dy, g)]
  }
  const pts = obbCorners(part.footprint).map(([x, y]) => [x + dx, y + dy] as Vec2)
  const x0 = Math.min(...pts.map((p) => p[0]))
  const x1 = Math.max(...pts.map((p) => p[0]))
  const y0 = Math.min(...pts.map((p) => p[1]))
  const y1 = Math.max(...pts.map((p) => p[1]))
  const reach = 10 * pxToMm
  let bestX: number | null = null
  let bestY: number | null = null
  for (const w of scene.walls) {
    const horizontal = Math.abs(w.y2 - w.y1) < 1
    const vertical = Math.abs(w.x2 - w.x1) < 1
    if (vertical) {
      const lo = Math.min(w.y1, w.y2)
      const hi = Math.max(w.y1, w.y2)
      if (y1 < lo || y0 > hi) continue
      for (const face of [w.x1 - w.thickness / 2, w.x1 + w.thickness / 2])
        for (const edge of [x0, x1]) {
          const s = face - edge
          if (Math.abs(s) < reach && (bestX === null || Math.abs(s) < Math.abs(bestX))) bestX = s
        }
    } else if (horizontal) {
      const lo = Math.min(w.x1, w.x2)
      const hi = Math.max(w.x1, w.x2)
      if (x1 < lo || x0 > hi) continue
      for (const face of [w.y1 - w.thickness / 2, w.y1 + w.thickness / 2])
        for (const edge of [y0, y1]) {
          const s = face - edge
          if (Math.abs(s) < reach && (bestY === null || Math.abs(s) < Math.abs(bestY))) bestY = s
        }
    }
  }
  const g = grid(scene.units)
  return [bestX !== null ? dx + bestX : snapTo(dx, g), bestY !== null ? dy + bestY : snapTo(dy, g)]
}

/** Where a new part goes: inside the room under the point, placed from that room's corner. */
export function placeAt(scene: Scene, p: Vec2): { parent: string | null; x: number; y: number } {
  const room = [...scene.rooms]
    .reverse()
    .find((r) => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.d)
  if (!room) return { parent: null, x: p[0], y: p[1] }
  return { parent: room.id, x: p[0] - room.x, y: p[1] - room.y }
}

export function newPartInput(scene: Scene, type: string, p: Vec2) {
  const t = registry.get(type)
  const units = scene.units
  const g = grid(units)
  const at = placeAt(scene, [snapTo(p[0], g), snapTo(p[1], g)])
  if (t?.placement === 'wall')
    return {
      type,
      parent: at.parent,
      attrs: {
        x1: lengthAttr(at.x, units),
        y1: lengthAttr(at.y, units),
        x2: lengthAttr(at.x + 3 * MM.ft, units),
        y2: lengthAttr(at.y, units),
      },
    }
  if (t?.placement === 'room')
    return {
      type,
      parent: null,
      attrs: { x: lengthAttr(snapTo(p[0], g), units), y: lengthAttr(snapTo(p[1], g), units), name: 'Room' },
    }
  return { type, parent: at.parent, attrs: { x: lengthAttr(at.x, units), y: lengthAttr(at.y, units) } }
}

export interface WallSnap {
  p: Vec2
  /** What it snapped to, for the hint. */
  to?: 'corner' | 'wall' | 'straight'
}

/** Snap a wall-drawing point: wall ends and room corners first, then straight lines from the start, then the grid. */
export function snapWallPoint(
  scene: Scene,
  start: Vec2 | null,
  p: Vec2,
  pxToMm: number,
  free = false,
): WallSnap {
  const g = grid(scene.units)
  if (free) return { p: [snapTo(p[0], g), snapTo(p[1], g)] }
  const reach = 10 * pxToMm
  let best: { d: number; p: Vec2 } | null = null
  const consider = (q: Vec2) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (d < reach && (!best || d < best.d)) best = { d, p: q }
  }
  for (const w of scene.walls) {
    consider([w.x1, w.y1])
    consider([w.x2, w.y2])
  }
  for (const r of scene.rooms)
    for (const c of [
      [r.x, r.y],
      [r.x + r.w, r.y],
      [r.x, r.y + r.d],
      [r.x + r.w, r.y + r.d],
    ] as Vec2[])
      consider(c)
  if (best) return { p: (best as { p: Vec2 }).p, to: 'corner' }
  if (start) {
    const dx = p[0] - start[0]
    const dy = p[1] - start[1]
    const angle = Math.atan2(dy, dx)
    const step = Math.PI / 4
    const near = Math.round(angle / step) * step
    if (Math.abs(angle - near) < (8 * Math.PI) / 180) {
      const l = snapTo(Math.hypot(dx, dy), g)
      return { p: [start[0] + Math.cos(near) * l, start[1] + Math.sin(near) * l], to: 'straight' }
    }
  }
  return { p: [snapTo(p[0], g), snapTo(p[1], g)] }
}

/** Find the wall under a point and where along it an opening of this width would sit. */
export function openingSpot(
  scene: Scene,
  p: Vec2,
  width: number,
  pxToMm: number,
): { wallId: string; offset: number; len: number } | null {
  let best: { d: number; wallId: string; offset: number; len: number } | null = null
  for (const w of scene.walls) {
    if (w.kind !== 'wall') continue
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1)
    if (L < width) continue
    const ux = (w.x2 - w.x1) / L
    const uy = (w.y2 - w.y1) / L
    const along = (p[0] - w.x1) * ux + (p[1] - w.y1) * uy
    const across = Math.abs(-(p[0] - w.x1) * uy + (p[1] - w.y1) * ux)
    if (along < 0 || along > L || across > Math.max(w.thickness, 14 * pxToMm)) continue
    if (!best || across < best.d) {
      const offset = Math.max(0, Math.min(L - width, snapTo(along - width / 2, grid(scene.units))))
      best = { d: across, wallId: w.id, offset, len: L }
    }
  }
  return best && { wallId: best.wallId, offset: best.offset, len: best.len }
}

/** Move several parts by the same amount, on the grid. Returns the new attributes for each. */
export function moveManyAttrs(
  doc: MakeRoomDoc,
  scene: Scene,
  ids: string[],
  dx: number,
  dy: number,
  free = false,
): Record<string, Record<string, string>> {
  const g = grid(scene.units)
  const sx = free ? dx : snapTo(dx, g)
  const sy = free ? dy : snapTo(dy, g)
  const out: Record<string, Record<string, string>> = {}
  for (const id of ids) {
    const attrs = moveAttrs(doc, scene, id, sx, sy)
    if (attrs) out[id] = attrs
  }
  return out
}

/** What to create to get a copy of a part, set one foot away so it doesn't hide the original. */
export function duplicateInput(doc: MakeRoomDoc, scene: Scene, id: string): CreateInput | null {
  const node = findNode(doc, id)
  const part = scene.parts.get(id)
  if (!node || !part) return null
  const units = scene.units
  const placement = registryFor(doc, registry).registry.get(node.type)?.placement
  const copy = (n: MakeRoomNode): CreateInput => ({
    type: n.type,
    attrs: { ...n.attrs },
    children: n.children.map(copy),
  })
  const input = copy(node)
  const attrs = input.attrs as Record<string, string>
  const shift = (k: string) => {
    const v = node.attrs[k] ? parseLength(node.attrs[k], units) : 0
    attrs[k] = lengthAttr(v + MM.ft, units)
  }
  if (placement === 'center' || placement === 'room') for (const k of ['x', 'y']) shift(k)
  if (placement === 'wall') for (const k of ['x1', 'x2']) shift(k)
  if (placement === 'in-wall') shift('offset')
  if (attrs.name) attrs.name = `${attrs.name} copy`
  return { ...input, parent: part.parentId === 'design' ? null : part.parentId }
}
