import type { MakeRoomNode } from './doc.ts'
import { parseLength, type Units } from './units.ts'

export type SettingKind = 'length' | 'number' | 'choice' | 'material' | 'text' | 'bool' | 'angle'

export interface SettingSpec {
  name: string
  label?: string
  kind: SettingKind
  default: string | number | boolean
  options?: string[]
  min?: number
  max?: number
  help?: string
}

export type SettingValue = string | number | boolean
export type Settings = Record<string, SettingValue>

/** A solid in the part's own coordinates. Boxes use their min corner. */
export type LocalSolid =
  | {
      kind: 'box'
      x: number
      y: number
      z: number
      w: number
      d: number
      h: number
      material: string
      nodeId?: string
    }
  | {
      kind: 'cylinder'
      x: number
      y: number
      z: number
      r: number
      h: number
      material: string
      nodeId?: string
    }
  | { kind: 'extrude'; points: [number, number][]; z: number; h: number; material: string; nodeId?: string }

/** A solid placed in the design. Boxes use their center on the floor plan and their bottom height. */
export type WorldSolid = (
  | { kind: 'box'; cx: number; cy: number; z: number; w: number; d: number; h: number; rot: number }
  | { kind: 'cylinder'; cx: number; cy: number; z: number; r: number; h: number }
  | { kind: 'extrude'; points: [number, number][]; z: number; h: number }
) & { material: string; nodeId: string; wallId?: string }

export type Placement = 'center' | 'room' | 'wall' | 'in-wall' | 'root'

export type Category =
  | 'structure'
  | 'room'
  | 'furniture'
  | 'fixture'
  | 'decor'
  | 'shape'
  | 'group'
  | 'reference'

export interface BuildContext {
  node: MakeRoomNode
  s: Settings
  units: Units
  ceiling: number
  /** Wall length, for parts placed by two end points. */
  length?: number
  /** Resolved settings of child nodes (walls use these for doors and windows). */
  children: { node: MakeRoomNode; s: Settings; type: PartType | undefined }[]
}

export interface PartType {
  type: string
  label: string
  group: string
  description?: string
  category: Category
  placement: Placement
  settings: SettingSpec[]
  /** Big pieces people walk around. Used by the walkway check. */
  walkway?: boolean
  /** Can hold other parts inside it (rooms, groups). */
  container?: boolean
  build(ctx: BuildContext): LocalSolid[]
  pack?: string
}

export interface Material {
  name: string
  label: string
  color: string
  finish: 'paint' | 'wood' | 'tile' | 'stone' | 'glass' | 'metal' | 'fabric' | 'plain'
  roughness?: number
  metalness?: number
  opacity?: number
}

export class SettingError extends Error {}

function bool(v: string): boolean {
  if (/^(true|yes|1|on)$/i.test(v)) return true
  if (/^(false|no|0|off)$/i.test(v)) return false
  throw new SettingError(`"${v}" isn't true or false`)
}

export function parseSetting(
  spec: SettingSpec,
  raw: string,
  units: Units,
  materials?: Map<string, Material>,
): SettingValue {
  switch (spec.kind) {
    case 'length': {
      const v = parseLength(raw, units)
      if (spec.min !== undefined && v < spec.min)
        throw new SettingError(`${spec.name} must be at least ${spec.min} mm`)
      return v
    }
    case 'number':
    case 'angle': {
      const v = Number(raw.replace(/°|deg$/g, '').trim())
      if (!Number.isFinite(v)) throw new SettingError(`${spec.name} must be a number, not "${raw}"`)
      if (spec.min !== undefined && v < spec.min)
        throw new SettingError(`${spec.name} must be at least ${spec.min}`)
      if (spec.max !== undefined && v > spec.max)
        throw new SettingError(`${spec.name} must be at most ${spec.max}`)
      return v
    }
    case 'choice': {
      const v = raw.trim().toLowerCase()
      if (spec.options && !spec.options.includes(v))
        throw new SettingError(`${spec.name} must be one of ${spec.options.join(', ')}, not "${raw}"`)
      return v
    }
    case 'material': {
      const v = raw.trim()
      if (materials && !materials.has(v) && !/^#[0-9a-f]{3,8}$/i.test(v))
        throw new SettingError(`Unknown material "${v}". Use a material name from list_types or a hex color.`)
      return v
    }
    case 'bool':
      return bool(raw)
    default:
      return raw
  }
}

export function defaultValue(spec: SettingSpec, units: Units): SettingValue {
  if (spec.kind === 'length' && typeof spec.default === 'string') return parseLength(spec.default, units)
  return spec.default
}

export function resolveSettings(
  type: PartType,
  attrs: Record<string, string>,
  units: Units,
  materials?: Map<string, Material>,
): { s: Settings; errors: string[] } {
  const s: Settings = {}
  const errors: string[] = []
  for (const spec of type.settings) {
    const raw = attrs[spec.name]
    if (raw === undefined || raw === '') {
      s[spec.name] = defaultValue(spec, units)
      continue
    }
    try {
      s[spec.name] = parseSetting(spec, raw, units, materials)
    } catch (e) {
      errors.push((e as Error).message)
      s[spec.name] = defaultValue(spec, units)
    }
  }
  return { s, errors }
}

/** Attributes every placed part understands, beyond its own settings. */
export const PLACEMENT_SETTINGS: Record<Placement, SettingSpec[]> = {
  center: [
    {
      name: 'x',
      kind: 'length',
      default: 0,
      help: 'Center of the part, from the left of its room or the design',
    },
    {
      name: 'y',
      kind: 'length',
      default: 0,
      help: 'Center of the part, from the top of its room or the design',
    },
    { name: 'z', kind: 'length', default: 0, help: 'Height of the bottom of the part above the floor' },
    {
      name: 'rotate',
      kind: 'angle',
      default: 0,
      help: 'Turn in degrees, clockwise in plan. 0 means the back faces up the plan.',
    },
  ],
  room: [
    { name: 'x', kind: 'length', default: 0, help: 'Left edge of the room' },
    { name: 'y', kind: 'length', default: 0, help: 'Top edge of the room' },
  ],
  wall: [
    { name: 'x1', kind: 'length', default: 0, help: 'Start of the wall centerline' },
    { name: 'y1', kind: 'length', default: 0 },
    { name: 'x2', kind: 'length', default: '10ft', help: 'End of the wall centerline' },
    { name: 'y2', kind: 'length', default: 0 },
  ],
  'in-wall': [
    {
      name: 'offset',
      kind: 'length',
      default: 0,
      help: 'Distance from the start of the wall to this opening',
    },
  ],
  root: [],
}

export const COMMON_ATTRS = ['name', 'hidden', 'locked'] as const

export class Registry {
  types = new Map<string, PartType>()
  materials = new Map<string, Material>()

  register(...types: PartType[]): this {
    for (const t of types) this.types.set(t.type, t)
    return this
  }

  registerMaterials(...ms: Material[]): this {
    for (const m of ms) this.materials.set(m.name, m)
    return this
  }

  get(type: string): PartType | undefined {
    return this.types.get(type)
  }

  clone(): Registry {
    const r = new Registry()
    r.types = new Map(this.types)
    r.materials = new Map(this.materials)
    return r
  }

  /** Placement plus type settings, in the order a settings panel shows them. */
  allSettings(type: PartType): SettingSpec[] {
    return [...PLACEMENT_SETTINGS[type.placement], ...type.settings]
  }
}
