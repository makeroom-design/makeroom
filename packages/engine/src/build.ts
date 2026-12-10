// Turns a design into what the app draws and checks: solids in the world, footprints, rooms and walls.

import type { MakeRoomDoc, MakeRoomNode, RecipeDef, RecipeShape } from './doc.ts'
import { docUnits } from './doc.ts'
import { evaluate, isBareNumber, type Vars } from './expr.ts'
import { type AABB3, applyT, compose, IDENTITY, type OBB, subtractBox, type Transform } from './geom2d.ts'
import {
  type BuildContext,
  type Category,
  type LocalSolid,
  type PartType,
  PLACEMENT_SETTINGS,
  type Registry,
  resolveSettings,
  type SettingSpec,
  type Settings,
  type WorldSolid,
} from './types.ts'
import { parseLength, tryParseLength, type Units } from './units.ts'

export interface BuiltPart {
  id: string
  type: string
  label: string
  name: string
  category: Category
  parentId: string | null
  roomId: string | null
  /** Plan footprint in design coordinates. Null for parts with nothing to draw. */
  footprint: OBB | null
  z0: number
  z1: number
  walkway: boolean
  transform: Transform
  settings: Settings
  hidden: boolean
  locked: boolean
}

export interface BuiltRoom {
  id: string
  name: string
  x: number
  y: number
  w: number
  d: number
  area: number
  floor: string
  label: boolean
}

export interface BuiltOpening {
  id: string
  type: 'door' | 'window' | 'opening'
  offset: number
  width: number
  height: number
  sill: number
  hinge: string
  swing: string
}

export interface BuiltWall {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  thickness: number
  height: number
  kind: 'wall' | 'railing'
  openings: BuiltOpening[]
}

export interface BuiltImage {
  id: string
  src: string
  x: number
  y: number
  w: number
  d: number
  opacity: number
  hidden: boolean
}

export interface Scene {
  units: Units
  ceiling: number
  solids: WorldSolid[]
  parts: Map<string, BuiltPart>
  order: string[]
  rooms: BuiltRoom[]
  images: BuiltImage[]
  walls: BuiltWall[]
  errors: { id: string; message: string }[]
  bounds: { x: number; y: number; w: number; d: number; h: number }
}

function recipeSetting(raw: Record<string, string>, units: Units): SettingSpec {
  const kind = (raw.kind ?? 'length') as SettingSpec['kind']
  const spec: SettingSpec = {
    name: raw.name,
    label: raw.label,
    kind,
    default:
      raw.default ?? (kind === 'bool' ? false : kind === 'number' ? 0 : kind === 'length' ? '1ft' : ''),
    options: raw.options ? raw.options.split(',').map((o) => o.trim().toLowerCase()) : undefined,
    min: raw.min !== undefined ? Number(raw.min) : undefined,
    max: raw.max !== undefined ? Number(raw.max) : undefined,
  }
  if (kind === 'number' || kind === 'angle') spec.default = Number(spec.default)
  if (kind === 'bool') spec.default = /^(true|yes|1)$/i.test(String(spec.default))
  if (kind === 'length' && typeof spec.default === 'string')
    spec.default = String(parseLength(spec.default, units))
  return spec
}

/** Builds a part type from a <makeroom-type> recipe: boxes, cylinders and extrusions with formulas. */
export function recipeType(def: RecipeDef, units: Units): PartType {
  const settings = def.settings.map((s) => recipeSetting(s, units))
  for (const s of settings) if (s.kind === 'length') s.default = Number(s.default)
  return {
    type: def.name,
    label: def.attrs.label ?? def.name.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
    group: def.attrs.group ?? 'Made in this file',
    description: def.attrs.description,
    category: (def.attrs.category as Category) ?? 'furniture',
    placement: 'center',
    walkway: def.attrs.walkway === 'true',
    settings,
    pack: 'recipe',
    build: ({ s }) => {
      const vars: Vars = {}
      for (const [k, v] of Object.entries(s)) if (typeof v !== 'string') vars[k] = Number(v)
      const solids = runShapes(def.shapes, vars, s, units)
      return recenter(solids)
    },
  }
}

function evalLen(src: string | undefined, vars: Vars, units: Units, fallback = 0): number {
  if (src === undefined || src === '') return fallback
  if (isBareNumber(src)) return parseLength(src, units)
  return evaluate(src, vars)
}

function runShapes(shapes: RecipeShape[], vars: Vars, s: Settings, units: Units): LocalSolid[] {
  let out: LocalSolid[] = []
  for (const shape of shapes) {
    const count = shape.attrs.repeat
      ? Math.max(0, Math.min(200, Math.floor(evaluate(shape.attrs.repeat, vars))))
      : 1
    for (let i = 0; i < count; i++) {
      const v: Vars = shape.attrs.repeat ? { ...vars, i } : vars
      if (shape.attrs.if && !evaluate(shape.attrs.if, v)) continue
      const a = shape.attrs
      const material =
        a.material && typeof s[a.material] === 'string'
          ? (s[a.material] as string)
          : (a.material ?? 'paint-warm-white')
      if (shape.kind === 'box') {
        let boxes: AABB3[] = [
          {
            x: evalLen(a.x, v, units),
            y: evalLen(a.y, v, units),
            z: evalLen(a.z, v, units),
            w: evalLen(a.w ?? a.width, v, units),
            d: evalLen(a.d ?? a.depth, v, units),
            h: evalLen(a.h ?? a.height, v, units),
          },
        ]
        for (const c of shape.children.filter((c) => c.kind === 'cut')) {
          const cut = cutBox(c.attrs, v, units)
          boxes = boxes.flatMap((b) => subtractBox(b, cut))
        }
        out.push(...boxes.map((b): LocalSolid => ({ kind: 'box', ...b, material })))
      } else if (shape.kind === 'cylinder') {
        const r = a.r ? evalLen(a.r, v, units) : evalLen(a.diameter ?? a.d, v, units) / 2
        out.push({
          kind: 'cylinder',
          x: evalLen(a.x, v, units),
          y: evalLen(a.y, v, units),
          z: evalLen(a.z, v, units),
          r,
          h: evalLen(a.h ?? a.height, v, units),
          material,
        })
      } else if (shape.kind === 'extrude') {
        const points = (a.points ?? '')
          .split(';')
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => {
            const [px, py] = p.split(',')
            return [evalLen(px?.trim(), v, units), evalLen(py?.trim(), v, units)] as [number, number]
          })
        if (points.length >= 3)
          out.push({
            kind: 'extrude',
            points,
            z: evalLen(a.z, v, units),
            h: evalLen(a.h ?? a.height, v, units),
            material,
          })
      } else if (shape.kind === 'cut') {
        const cut = cutBox(a, v, units)
        out = out.flatMap((sol): LocalSolid[] =>
          sol.kind === 'box' ? subtractBox(sol, cut).map((b) => ({ ...sol, ...b })) : [sol],
        )
      } else if (shape.kind === 'group') {
        const dx = evalLen(a.x, v, units)
        const dy = evalLen(a.y, v, units)
        const dz = evalLen(a.z, v, units)
        for (const sol of runShapes(shape.children, v, s, units)) {
          if (sol.kind === 'extrude')
            out.push({ ...sol, z: sol.z + dz, points: sol.points.map(([px, py]) => [px + dx, py + dy]) })
          else out.push({ ...sol, x: sol.x + dx, y: sol.y + dy, z: sol.z + dz })
        }
      } else {
        throw new Error(`Recipes can use box, cylinder, extrude, cut and group, not "${shape.kind}"`)
      }
    }
  }
  return out
}

function cutBox(a: Record<string, string>, v: Vars, units: Units): AABB3 {
  return {
    x: evalLen(a.x, v, units),
    y: evalLen(a.y, v, units),
    z: evalLen(a.z, v, units),
    w: evalLen(a.w ?? a.width, v, units),
    d: evalLen(a.d ?? a.depth, v, units),
    h: evalLen(a.h ?? a.height, v, units),
  }
}

function localBounds(solids: LocalSolid[]) {
  let x0 = Number.POSITIVE_INFINITY
  let y0 = x0
  let z0 = x0
  let x1 = Number.NEGATIVE_INFINITY
  let y1 = x1
  let z1 = x1
  for (const s of solids) {
    if (s.kind === 'box') {
      x0 = Math.min(x0, s.x)
      x1 = Math.max(x1, s.x + s.w)
      y0 = Math.min(y0, s.y)
      y1 = Math.max(y1, s.y + s.d)
      z0 = Math.min(z0, s.z)
      z1 = Math.max(z1, s.z + s.h)
    } else if (s.kind === 'cylinder') {
      x0 = Math.min(x0, s.x - s.r)
      x1 = Math.max(x1, s.x + s.r)
      y0 = Math.min(y0, s.y - s.r)
      y1 = Math.max(y1, s.y + s.r)
      z0 = Math.min(z0, s.z)
      z1 = Math.max(z1, s.z + s.h)
    } else {
      for (const [px, py] of s.points) {
        x0 = Math.min(x0, px)
        x1 = Math.max(x1, px)
        y0 = Math.min(y0, py)
        y1 = Math.max(y1, py)
      }
      z0 = Math.min(z0, s.z)
      z1 = Math.max(z1, s.z + s.h)
    }
  }
  return { x0, y0, z0, x1, y1, z1, empty: !Number.isFinite(x0) }
}

/** Shift solids so their plan footprint is centered on the part's origin. */
export function recenter(solids: LocalSolid[]): LocalSolid[] {
  const b = localBounds(solids)
  if (b.empty) return solids
  const dx = -(b.x0 + b.x1) / 2
  const dy = -(b.y0 + b.y1) / 2
  return solids.map((s) =>
    s.kind === 'extrude'
      ? { ...s, points: s.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) }
      : { ...s, x: s.x + dx, y: s.y + dy },
  )
}

function toWorld(s: LocalSolid, t: Transform, nodeId: string, wallId?: string): WorldSolid {
  const id = s.nodeId ?? nodeId
  if (s.kind === 'box') {
    const [cx, cy] = applyT(t, s.x + s.w / 2, s.y + s.d / 2)
    return {
      kind: 'box',
      cx,
      cy,
      z: t.z + s.z,
      w: s.w,
      d: s.d,
      h: s.h,
      rot: t.rot,
      material: s.material,
      nodeId: id,
      wallId,
    }
  }
  if (s.kind === 'cylinder') {
    const [cx, cy] = applyT(t, s.x, s.y)
    return {
      kind: 'cylinder',
      cx,
      cy,
      z: t.z + s.z,
      r: s.r,
      h: s.h,
      material: s.material,
      nodeId: id,
      wallId,
    }
  }
  return {
    kind: 'extrude',
    points: s.points.map(([x, y]) => applyT(t, x, y)),
    z: t.z + s.z,
    h: s.h,
    material: s.material,
    nodeId: id,
    wallId,
  }
}

/** The registry plus this file's recipe parts. */
export function registryFor(doc: MakeRoomDoc, base: Registry): { registry: Registry; errors: string[] } {
  if (!doc.types.length) return { registry: base, errors: [] }
  const registry = base.clone()
  const errors: string[] = []
  for (const def of doc.types) {
    try {
      registry.register(recipeType(def, docUnits(doc)))
    } catch (e) {
      errors.push(`Part type "${def.name}": ${(e as Error).message}`)
    }
  }
  return { registry, errors }
}

/** Settings that are sizes, which can't go below zero. Positions can. */
const SIZES = ['width', 'depth', 'height', 'length', 'diameter', 'thickness', 'radius', 'spacing']

export function buildScene(doc: MakeRoomDoc, base: Registry): Scene {
  const units = docUnits(doc)
  const { registry, errors: typeErrors } = registryFor(doc, base)
  const ceiling = tryParseLength(doc.root.attrs.ceiling, units) ?? parseLength('10ft')
  const scene: Scene = {
    units,
    ceiling,
    solids: [],
    parts: new Map(),
    order: [],
    rooms: [],
    images: [],
    walls: [],
    errors: typeErrors.map((message) => ({ id: 'design', message })),
    bounds: { x: 0, y: 0, w: 0, d: 0, h: 0 },
  }
  const frames = new Map<string, { t: Transform; solids: LocalSolid[] }>()
  const addFrame = (id: string, t: Transform, s: LocalSolid) => {
    const f = frames.get(id)
    if (f) f.solids.push(s)
    else frames.set(id, { t, solids: [s] })
  }

  const placementOf = (
    type: PartType,
    node: MakeRoomNode,
  ): { t: Transform; length?: number; errors: string[] } => {
    const errors: string[] = []
    const len = (k: string, fallback = 0) => {
      const raw = node.attrs[k]
      if (raw === undefined || raw === '') return fallback
      try {
        return parseLength(raw, units)
      } catch (e) {
        errors.push(`${k}: ${(e as Error).message}`)
        return fallback
      }
    }
    if (type.placement === 'room') return { t: { x: len('x'), y: len('y'), z: 0, rot: 0 }, errors }
    if (type.placement === 'wall') {
      const x1 = len('x1')
      const y1 = len('y1')
      const x2 = len('x2', x1 + parseLength('10ft'))
      const y2 = len('y2', y1)
      return {
        t: { x: x1, y: y1, z: 0, rot: Math.atan2(y2 - y1, x2 - x1) },
        length: Math.hypot(x2 - x1, y2 - y1),
        errors,
      }
    }
    if (type.placement === 'center') {
      const rot = Number(node.attrs.rotate ?? 0)
      if (!Number.isFinite(rot)) errors.push(`rotate must be a number of degrees`)
      return {
        t: { x: len('x'), y: len('y'), z: len('z'), rot: ((Number.isFinite(rot) ? rot : 0) * Math.PI) / 180 },
        errors,
      }
    }
    return { t: IDENTITY, errors }
  }

  const visit = (
    node: MakeRoomNode,
    parent: MakeRoomNode | null,
    parentT: Transform,
    roomId: string | null,
    hidden: boolean,
  ) => {
    const type = registry.get(node.type)
    const isHidden = hidden || node.attrs.hidden === 'true'
    if (!type) {
      scene.errors.push({
        id: node.id,
        message: `Unknown part type "${node.type}". Call list_types to see what's available.`,
      })
      return
    }
    const { s, errors } = resolveSettings(type, node.attrs, units, registry.materials)
    const placed =
      type.placement === 'in-wall' ? { t: parentT, errors: [] as string[] } : placementOf(type, node)
    for (const message of [...errors, ...placed.errors]) scene.errors.push({ id: node.id, message })
    // A size below zero has no meaning, and parts quietly ignore it. Say so instead.
    for (const k of SIZES) {
      const size = node.attrs[k] === undefined ? undefined : tryParseLength(node.attrs[k], units)
      if (size !== undefined && size < 0)
        scene.errors.push({ id: node.id, message: `${k} can't be less than 0. It is "${node.attrs[k]}".` })
    }
    if (type.placement === 'in-wall') {
      // A door or window is cut out of the wall it sits in. On its own it draws nothing.
      if (!parent || registry.get(parent.type)?.placement !== 'wall')
        scene.errors.push({
          id: node.id,
          message: `A ${type.label.toLowerCase()} goes inside a wall. Put it in a wall, with offset as the distance from the wall's start.`,
        })
      else if (node.attrs.offset !== undefined && node.attrs.offset !== '')
        try {
          parseLength(node.attrs.offset, units)
        } catch (e) {
          scene.errors.push({ id: node.id, message: `offset: ${(e as Error).message}` })
        }
    }
    const t = type.placement === 'in-wall' ? parentT : compose(parentT, placed.t)
    const myRoom = type.category === 'room' ? node.id : roomId
    const children = node.children.map((c) => {
      const ct = registry.get(c.type)
      const cs = ct ? resolveSettings(ct, c.attrs, units, registry.materials) : { s: {}, errors: [] }
      if (ct?.placement === 'in-wall') {
        const off = tryParseLength(c.attrs.offset, units)
        cs.s.offset = off ?? 0
      }
      return { node: c, s: cs.s, type: ct }
    })
    const ctx: BuildContext = { node, s, units, ceiling, children, length: placed.length }
    let solids: LocalSolid[] = []
    try {
      solids = type.build(ctx)
    } catch (e) {
      scene.errors.push({ id: node.id, message: (e as Error).message })
    }
    for (const sol of solids) {
      addFrame(sol.nodeId ?? node.id, t, sol)
      if (
        !isHidden &&
        !(sol.nodeId && node.children.find((c) => c.id === sol.nodeId)?.attrs.hidden === 'true')
      )
        scene.solids.push(toWorld(sol, t, node.id, type.placement === 'wall' ? node.id : undefined))
    }
    scene.parts.set(node.id, {
      id: node.id,
      type: node.type,
      label: type.label,
      name: node.attrs.name || type.label,
      category: type.category,
      parentId: parent?.id ?? null,
      roomId: type.category === 'room' ? null : myRoom,
      footprint: null,
      z0: 0,
      z1: 0,
      walkway: !!type.walkway,
      transform: t,
      settings: s,
      hidden: isHidden,
      locked: node.attrs.locked === 'true',
    })
    scene.order.push(node.id)
    if (type.category === 'reference') {
      const w = s.width as number
      const d = s.depth as number
      scene.images.push({
        id: node.id,
        src: String(s.src),
        x: t.x,
        y: t.y,
        w,
        d,
        opacity: Number(s.opacity),
        hidden: isHidden,
      })
      scene.parts.get(node.id)!.footprint = { cx: t.x + w / 2, cy: t.y + d / 2, w, d, rot: 0 }
    }
    if (type.category === 'room') {
      scene.rooms.push({
        id: node.id,
        name: node.attrs.name || 'Room',
        x: t.x,
        y: t.y,
        w: s.width as number,
        d: s.depth as number,
        area: (s.width as number) * (s.depth as number),
        floor: s.floor as string,
        label: s.label !== false,
      })
    }
    if (type.placement === 'wall') {
      const [x2, y2] = applyT(t, placed.length ?? 0, 0)
      scene.walls.push({
        id: node.id,
        x1: t.x,
        y1: t.y,
        x2,
        y2,
        thickness: node.type === 'railing' ? 50 : (s.thickness as number),
        height: node.type === 'railing' ? (s.height as number) : (s.height as number) || ceiling,
        kind: node.type === 'railing' ? 'railing' : 'wall',
        openings: children
          .filter((c) => c.type?.placement === 'in-wall')
          .map((c) => ({
            id: c.node.id,
            type: c.node.type as BuiltOpening['type'],
            offset: c.s.offset as number,
            width: c.s.width as number,
            height: c.s.height as number,
            sill: (c.s.sill as number) ?? 0,
            hinge: (c.s.hinge as string) ?? 'left',
            swing: (c.s.swing as string) ?? 'in',
          })),
      })
    }
    for (const c of children) {
      if (c.type?.placement === 'in-wall') {
        visit(c.node, node, t, myRoom, isHidden)
      } else visit(c.node, node, t, myRoom, isHidden)
    }
  }

  for (const c of doc.root.children) visit(c, doc.root, IDENTITY, null, false)

  // Footprints from each part's own solids.
  let bx0 = Number.POSITIVE_INFINITY
  let by0 = bx0
  let bx1 = Number.NEGATIVE_INFINITY
  let by1 = bx1
  let bh = 0
  for (const [id, f] of frames) {
    const part = scene.parts.get(id)
    if (!part) continue
    const b = localBounds(f.solids)
    if (b.empty) continue
    const [cx, cy] = applyT(f.t, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)
    part.footprint = { cx, cy, w: b.x1 - b.x0, d: b.y1 - b.y0, rot: f.t.rot }
    part.z0 = f.t.z + b.z0
    part.z1 = f.t.z + b.z1
    for (const s of scene.solids.filter((s) => s.nodeId === id)) {
      const pts =
        s.kind === 'extrude'
          ? s.points
          : s.kind === 'cylinder'
            ? [
                [s.cx - s.r, s.cy - s.r],
                [s.cx + s.r, s.cy + s.r],
              ]
            : boxCorners(s)
      for (const [px, py] of pts) {
        bx0 = Math.min(bx0, px)
        bx1 = Math.max(bx1, px)
        by0 = Math.min(by0, py)
        by1 = Math.max(by1, py)
      }
      bh = Math.max(bh, s.z + s.h)
    }
  }
  // Parts outside any parent room take the room they sit in.
  for (const part of scene.parts.values()) {
    if (part.roomId || part.category === 'room' || !part.footprint) continue
    const room = scene.rooms.find((r) => within(part.footprint!.cx, part.footprint!.cy, r))
    if (room) part.roomId = room.id
  }
  // Plan images count toward the extent, so a design that is only a traced picture still fits the view.
  for (const im of scene.images) {
    if (im.hidden) continue
    bx0 = Math.min(bx0, im.x)
    by0 = Math.min(by0, im.y)
    bx1 = Math.max(bx1, im.x + im.w)
    by1 = Math.max(by1, im.y + im.d)
  }
  if (Number.isFinite(bx0)) scene.bounds = { x: bx0, y: by0, w: bx1 - bx0, d: by1 - by0, h: bh }
  return scene
}

function boxCorners(s: { cx: number; cy: number; w: number; d: number; rot: number }): [number, number][] {
  const t = { x: s.cx, y: s.cy, z: 0, rot: s.rot }
  return [
    applyT(t, -s.w / 2, -s.d / 2),
    applyT(t, s.w / 2, -s.d / 2),
    applyT(t, s.w / 2, s.d / 2),
    applyT(t, -s.w / 2, s.d / 2),
  ]
}

function within(x: number, y: number, r: BuiltRoom): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.d
}

export function placementSettings(type: PartType): SettingSpec[] {
  return PLACEMENT_SETTINGS[type.placement]
}
