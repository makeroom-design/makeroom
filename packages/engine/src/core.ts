// Parts every design can use: the design itself, rooms, walls and what goes in them, plus plain shapes.

import { type AABB3, subtractBox } from './geom2d.ts'
import type { LocalSolid, Material, PartType } from './types.ts'

const box = (b: AABB3, material: string, nodeId?: string): LocalSolid => ({
  kind: 'box',
  ...b,
  material,
  nodeId,
})

export const DESIGN: PartType = {
  type: 'design',
  label: 'Design',
  group: 'Structure',
  category: 'group',
  placement: 'root',
  container: true,
  settings: [
    {
      name: 'units',
      kind: 'choice',
      default: 'ft',
      options: ['ft', 'm'],
      help: 'Feet and inches, or metric',
    },
    { name: 'ceiling', kind: 'length', default: '10ft', help: 'Default wall height' },
    { name: 'name', kind: 'text', default: '' },
  ],
  build: () => [],
}

export const ROOM: PartType = {
  type: 'room',
  label: 'Room',
  group: 'Structure',
  description:
    'A floor area with a name. x, y is its top-left corner. Parts inside it are placed from that corner.',
  category: 'room',
  placement: 'room',
  container: true,
  settings: [
    { name: 'width', kind: 'length', default: '12ft', min: 1 },
    { name: 'depth', kind: 'length', default: '12ft', min: 1 },
    { name: 'floor', kind: 'material', default: 'oak', help: 'Floor finish' },
    {
      name: 'label',
      kind: 'bool',
      default: true,
      help: 'Show the name and size on the plan. Turn off for extra floor areas of a room.',
    },
  ],
  build: ({ s, node }) => [
    box(
      { x: 0, y: 0, z: -30, w: s.width as number, d: s.depth as number, h: 30 },
      s.floor as string,
      node.id,
    ),
  ],
}

export const WALL: PartType = {
  type: 'wall',
  label: 'Wall',
  group: 'Structure',
  description: 'A straight wall from (x1, y1) to (x2, y2). Put doors, windows and openings inside it.',
  category: 'structure',
  placement: 'wall',
  container: true,
  settings: [
    { name: 'height', kind: 'length', default: 0, help: 'Leave empty to use the ceiling height' },
    { name: 'thickness', kind: 'length', default: '4.5in', min: 10 },
    { name: 'material', kind: 'material', default: 'paint-warm-white' },
  ],
  build: ({ s, ceiling, children, length: len = 0 }) => {
    const t = s.thickness as number
    const h = (s.height as number) || ceiling
    let parts: AABB3[] = [{ x: 0, y: -t / 2, z: 0, w: len, d: t, h }]
    const extra: LocalSolid[] = []
    for (const c of children) {
      if (c.type?.placement !== 'in-wall') continue
      const o = c.s.offset as number
      const w = c.s.width as number
      if (c.node.type === 'door' || c.node.type === 'opening') {
        const dh = c.s.height as number
        const cut = { x: o, y: -t, z: 0, w, d: t * 2, h: dh }
        parts = parts.flatMap((p) => subtractBox(p, cut))
        if (c.node.type === 'door') {
          const leaf = 40
          const hingeLeft = c.s.hinge !== 'right'
          const inward = c.s.swing !== 'out'
          const hx = hingeLeft ? o : o + w - leaf
          const y0 = inward ? t / 2 : -t / 2 - w
          if (c.s.open !== false)
            extra.push(
              box({ x: hx, y: y0, z: 5, w: leaf, d: w, h: dh - 15 }, c.s.material as string, c.node.id),
            )
          else
            extra.push(
              box({ x: o, y: -leaf / 2, z: 5, w, d: leaf, h: dh - 15 }, c.s.material as string, c.node.id),
            )
          // The frame the door hangs in: a lining down each side and across the top, a little proud of the wall.
          const lining = 28
          const proud = 12
          const frame = { y: -t / 2 - proud, d: t + proud * 2 }
          const wood = c.s.material as string
          if (w > lining * 4 && dh > lining * 2) {
            extra.push(box({ x: o, z: 0, w: lining, h: dh, ...frame }, wood, c.node.id))
            extra.push(box({ x: o + w - lining, z: 0, w: lining, h: dh, ...frame }, wood, c.node.id))
            extra.push(box({ x: o, z: dh - lining, w, h: lining, ...frame }, wood, c.node.id))
          }
        }
      } else if (c.node.type === 'window') {
        const sill = c.s.sill as number
        const wh = c.s.height as number
        const cut = { x: o, y: -t, z: sill, w, d: t * 2, h: wh }
        parts = parts.flatMap((p) => subtractBox(p, cut))
        extra.push(box({ x: o, y: -6, z: sill, w, d: 12, h: wh }, 'glass', c.node.id))
        const metal = c.s.frame as string
        extra.push(box({ x: o, y: -t / 2 - 15, z: sill - 30, w, d: t + 30, h: 30 }, metal, c.node.id))
        // The frame around the glass, and upright bars that split a wide window into panes.
        const bar = 45
        const deep = { y: -32, d: 64 }
        if (w > bar * 4 && wh > bar * 4) {
          extra.push(box({ x: o, z: sill, w, h: bar, ...deep }, metal, c.node.id))
          extra.push(box({ x: o, z: sill + wh - bar, w, h: bar, ...deep }, metal, c.node.id))
          extra.push(box({ x: o, z: sill, w: bar, h: wh, ...deep }, metal, c.node.id))
          extra.push(box({ x: o + w - bar, z: sill, w: bar, h: wh, ...deep }, metal, c.node.id))
          const panes = Math.max(1, Math.round(w / 800))
          for (let i = 1; i < panes; i++)
            extra.push(
              box({ x: o + (w * i) / panes - 18, y: -26, z: sill, w: 36, d: 52, h: wh }, metal, c.node.id),
            )
        }
      }
    }
    return [...parts.map((p) => box(p, s.material as string)), ...extra]
  },
}

const opening = (type: string, label: string, extra: PartType['settings']): PartType => ({
  type,
  label,
  group: 'Structure',
  description: `Goes inside a wall. offset is measured from the wall's start (x1, y1).`,
  category: 'structure',
  placement: 'in-wall',
  settings: extra,
  build: () => [],
})

export const DOOR = opening('door', 'Door', [
  { name: 'width', kind: 'length', default: '3ft', min: 100 },
  { name: 'height', kind: 'length', default: '7ft', min: 100 },
  {
    name: 'hinge',
    kind: 'choice',
    default: 'left',
    options: ['left', 'right'],
    help: 'Seen from the wall start',
  },
  {
    name: 'swing',
    kind: 'choice',
    default: 'in',
    options: ['in', 'out'],
    help: 'in opens to the right of the wall direction',
  },
  { name: 'open', kind: 'bool', default: true, help: 'Show the door open' },
  { name: 'material', kind: 'material', default: 'oak' },
])

export const WINDOW = opening('window', 'Window', [
  { name: 'width', kind: 'length', default: '4ft', min: 100 },
  { name: 'height', kind: 'length', default: '4ft', min: 100 },
  { name: 'sill', kind: 'length', default: '3ft', help: 'Height of the bottom of the window' },
  { name: 'frame', kind: 'material', default: 'metal-white' },
])

export const OPENING = opening('opening', 'Opening', [
  { name: 'width', kind: 'length', default: '4ft', min: 100 },
  { name: 'height', kind: 'length', default: '7ft', min: 100 },
])

export const RAILING: PartType = {
  type: 'railing',
  label: 'Railing',
  group: 'Structure',
  description: 'A balcony railing from (x1, y1) to (x2, y2).',
  category: 'structure',
  placement: 'wall',
  settings: [
    { name: 'height', kind: 'length', default: '3.5ft' },
    { name: 'material', kind: 'material', default: 'metal-black' },
  ],
  build: ({ s, length: len = 0 }) => {
    const h = s.height as number
    return [
      box({ x: 0, y: -25, z: h - 50, w: len, d: 50, h: 50 }, s.material as string),
      box({ x: 0, y: -8, z: 100, w: len, d: 16, h: h - 150 }, 'glass'),
      box({ x: 0, y: -25, z: 0, w: len, d: 50, h: 100 }, s.material as string),
    ]
  },
}

export const COLUMN: PartType = {
  type: 'column',
  label: 'Column',
  group: 'Structure',
  category: 'structure',
  placement: 'center',
  settings: [
    { name: 'width', kind: 'length', default: '1ft' },
    { name: 'depth', kind: 'length', default: '1ft' },
    { name: 'height', kind: 'length', default: 0, help: 'Leave empty to use the ceiling height' },
    { name: 'material', kind: 'material', default: 'paint-warm-white' },
  ],
  build: ({ s, ceiling }) => {
    const w = s.width as number
    const d = s.depth as number
    return [
      box({ x: -w / 2, y: -d / 2, z: 0, w, d, h: (s.height as number) || ceiling }, s.material as string),
    ]
  },
}

export const GROUP: PartType = {
  type: 'group',
  label: 'Group',
  group: 'Anything',
  description: 'Holds parts so they move together. Children are placed from the group center.',
  category: 'group',
  placement: 'center',
  container: true,
  settings: [],
  build: () => [],
}

export const BOX: PartType = {
  type: 'box',
  label: 'Box',
  group: 'Anything',
  description: 'A plain box. Good for anything the packs lack.',
  category: 'shape',
  placement: 'center',
  settings: [
    { name: 'width', kind: 'length', default: '2ft', min: 1 },
    { name: 'depth', kind: 'length', default: '2ft', min: 1 },
    { name: 'height', kind: 'length', default: '2ft', min: 1 },
    { name: 'material', kind: 'material', default: 'paint-warm-white' },
  ],
  build: ({ s }) => {
    const w = s.width as number
    const d = s.depth as number
    return [box({ x: -w / 2, y: -d / 2, z: 0, w, d, h: s.height as number }, s.material as string)]
  },
}

export const CYLINDER: PartType = {
  type: 'cylinder',
  label: 'Cylinder',
  group: 'Anything',
  category: 'shape',
  placement: 'center',
  settings: [
    { name: 'diameter', kind: 'length', default: '2ft', min: 1 },
    { name: 'height', kind: 'length', default: '2ft', min: 1 },
    { name: 'material', kind: 'material', default: 'paint-warm-white' },
  ],
  build: ({ s }) => [
    {
      kind: 'cylinder',
      x: 0,
      y: 0,
      z: 0,
      r: (s.diameter as number) / 2,
      h: s.height as number,
      material: s.material as string,
    },
  ],
}

export const IMAGE: PartType = {
  type: 'image',
  label: 'Plan image',
  group: 'Structure',
  description:
    'A picture to trace over, like a brochure floor plan. x, y is its top-left corner. Set width to the real width the picture covers.',
  category: 'reference',
  placement: 'room',
  settings: [
    {
      name: 'src',
      kind: 'text',
      default: '',
      help: 'The picture, as stored in the Make Room folder (assets/…)',
    },
    { name: 'width', kind: 'length', default: '40ft', min: 1, help: 'Real width the picture covers' },
    {
      name: 'depth',
      kind: 'length',
      default: '30ft',
      min: 1,
      help: 'Real height the picture covers. Keep the picture’s proportions.',
    },
    { name: 'opacity', kind: 'number', default: 0.6, min: 0, max: 1, help: 'How strongly it shows, 0 to 1' },
  ],
  build: () => [],
}

export const CORE_TYPES = [
  DESIGN,
  IMAGE,
  ROOM,
  WALL,
  DOOR,
  WINDOW,
  OPENING,
  RAILING,
  COLUMN,
  GROUP,
  BOX,
  CYLINDER,
]

export const CORE_MATERIALS: Material[] = [
  { name: 'paint-warm-white', label: 'Warm white paint', color: '#EFEBE2', finish: 'paint' },
  { name: 'oak', label: 'Oak', color: '#D9BE96', finish: 'wood' },
  { name: 'glass', label: 'Glass', color: '#A9CBD0', finish: 'glass', opacity: 0.45 },
  { name: 'metal-white', label: 'White metal', color: '#E8ECEC', finish: 'metal', metalness: 0.3 },
  { name: 'metal-black', label: 'Black metal', color: '#2B2F31', finish: 'metal', metalness: 0.4 },
]
