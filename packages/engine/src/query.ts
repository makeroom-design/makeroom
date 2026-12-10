// Answers for agents and the app: describe parts, find them, measure them.

import type { BuiltPart, Scene } from './build.ts'
import type { MakeRoomDoc } from './doc.ts'
import { findNode } from './doc.ts'
import { obbCorners, polyDistance } from './geom2d.ts'
import type { PartType, Registry, SettingSpec } from './types.ts'
import { formatArea, formatLength, lengthAttr } from './units.ts'

export function describeSetting(spec: SettingSpec, units: 'ft' | 'm'): Record<string, unknown> {
  const out: Record<string, unknown> = { name: spec.name, kind: spec.kind }
  if (spec.kind === 'length' && typeof spec.default === 'number')
    out.default = spec.default ? lengthAttr(spec.default, units) : ''
  else out.default = spec.default
  if (spec.options) out.options = spec.options
  if (spec.help) out.help = spec.help
  return out
}

export function describeType(t: PartType, registry: Registry, units: 'ft' | 'm'): Record<string, unknown> {
  return {
    type: t.type,
    tag: `makeroom-${t.type}`,
    label: t.label,
    group: t.group,
    ...(t.description ? { description: t.description } : {}),
    placement: t.placement,
    settings: registry.allSettings(t).map((s) => describeSetting(s, units)),
  }
}

export interface PartSummary {
  id: string
  type: string
  name: string
  room?: string
  /** Center and size on the plan, in the design's units. */
  at?: string
  size?: string
  attrs: Record<string, string>
}

export function summarize(scene: Scene, doc: MakeRoomDoc, p: BuiltPart): PartSummary {
  const u = scene.units
  const node = findNode(doc, p.id)
  const out: PartSummary = { id: p.id, type: p.type, name: p.name, attrs: node?.attrs ?? {} }
  if (p.roomId) out.room = scene.parts.get(p.roomId)?.name
  if (p.footprint) {
    out.at = `${lengthAttr(p.footprint.cx, u)}, ${lengthAttr(p.footprint.cy, u)}`
    out.size = `${formatLength(p.footprint.w, u)} × ${formatLength(p.footprint.d, u)} × ${formatLength(p.z1 - p.z0, u)}`
  }
  return out
}

export interface FindQuery {
  type?: string
  name?: string
  room?: string
  ids?: string[]
}

export function findParts(scene: Scene, q: FindQuery): BuiltPart[] {
  const name = q.name?.toLowerCase()
  const roomQ = q.room?.toLowerCase()
  return scene.order
    .map((id) => scene.parts.get(id)!)
    .filter((p) => {
      if (q.ids?.length && !q.ids.includes(p.id)) return false
      if (q.type && p.type !== q.type) return false
      if (name && !p.name.toLowerCase().includes(name) && !p.id.toLowerCase().includes(name)) return false
      if (roomQ) {
        const room = p.roomId ? scene.parts.get(p.roomId) : undefined
        if (!room || (room.id.toLowerCase() !== roomQ && !room.name.toLowerCase().includes(roomQ)))
          return false
      }
      return true
    })
}

export function measure(scene: Scene, a: string, b?: string): Record<string, string | number> {
  const u = scene.units
  const pa = scene.parts.get(a)
  if (!pa) throw new Error(`No part with id "${a}"`)
  if (!b) {
    const room = scene.rooms.find((r) => r.id === a)
    if (room)
      return {
        id: a,
        name: room.name,
        width: formatLength(room.w, u),
        depth: formatLength(room.d, u),
        area: formatArea(room.area, u),
      }
    const wall = scene.walls.find((w) => w.id === a)
    if (wall)
      return {
        id: a,
        name: pa.name,
        length: formatLength(Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1), u),
        height: formatLength(wall.height, u),
      }
    if (!pa.footprint) return { id: a, name: pa.name }
    return {
      id: a,
      name: pa.name,
      width: formatLength(pa.footprint.w, u),
      depth: formatLength(pa.footprint.d, u),
      height: formatLength(pa.z1 - pa.z0, u),
    }
  }
  const pb = scene.parts.get(b)
  if (!pb) throw new Error(`No part with id "${b}"`)
  if (!pa.footprint || !pb.footprint) throw new Error('Both parts need something to measure')
  const gap = polyDistance(obbCorners(pa.footprint), obbCorners(pb.footprint))
  const center = Math.hypot(pa.footprint.cx - pb.footprint.cx, pa.footprint.cy - pb.footprint.cy)
  return {
    from: a,
    to: b,
    gap: formatLength(gap.dist, u),
    gap_mm: Math.round(gap.dist),
    center_to_center: formatLength(center, u),
  }
}
