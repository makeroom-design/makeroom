// The homes pack: furniture, kitchen, bath and finishing touches, plus the materials they use.
// Builders work from the back-left corner (y = 0 is the back) and are centered afterwards.

import {
  type LocalSolid,
  type Material,
  type PartType,
  recenter,
  type SettingSpec,
  type Settings,
} from '@makeroom/engine'

const FT = 304.8
const IN = 25.4

const B = (
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  material: string,
): LocalSolid => ({
  kind: 'box',
  x,
  y,
  z,
  w: Math.max(w, 1),
  d: Math.max(d, 1),
  h: Math.max(h, 1),
  material,
})
const C = (x: number, y: number, z: number, r: number, h: number, material: string): LocalSolid => ({
  kind: 'cylinder',
  x,
  y,
  z,
  r,
  h,
  material,
})

const n = (s: Settings, k: string) => s[k] as number
const m = (s: Settings, k: string) => s[k] as string

type Def = Omit<PartType, 'placement' | 'build' | 'pack'> & {
  build: (s: Settings, ceiling: number) => LocalSolid[]
}

function part(def: Def): PartType {
  return {
    ...def,
    placement: 'center',
    pack: 'homes',
    build: ({ s, ceiling }) => recenter(def.build(s, ceiling)),
  }
}

const len = (name: string, def: string, help?: string): SettingSpec => ({
  name,
  kind: 'length',
  default: def,
  min: 1,
  help,
})
const mat = (def: string, name = 'material'): SettingSpec => ({ name, kind: 'material', default: def })

function legs(w: number, d: number, h: number, t: number, inset: number, material: string): LocalSolid[] {
  return [
    B(inset, inset, 0, t, t, h, material),
    B(w - inset - t, inset, 0, t, t, h, material),
    B(inset, d - inset - t, 0, t, t, h, material),
    B(w - inset - t, d - inset - t, 0, t, t, h, material),
  ]
}

function sofaBody(w: number, d: number, material: string, chaise: 'none' | 'left' | 'right'): LocalSolid[] {
  const arm = 6 * IN
  const back = 8 * IN
  const seatH = 1.45 * FT
  const out = [
    B(0, 0, 0, w, d, seatH, material),
    B(0, 0, seatH, w, back, 1.25 * FT, material),
    B(0, 0, seatH, arm, d, 0.6 * FT, material),
    B(w - arm, 0, seatH, arm, d, 0.6 * FT, material),
  ]
  if (chaise !== 'none') {
    const cw = 2.6 * FT
    const x = chaise === 'left' ? 0 : w - cw
    out.push(B(x, d, 0, cw, 2.6 * FT, seatH, material))
    out.push(B(chaise === 'left' ? 0 : w - arm, d, seatH, arm, 2.6 * FT, 0.6 * FT, material))
  }
  return out
}

const SOFA = part({
  type: 'sofa',
  label: 'Sofa',
  group: 'Living',
  description: 'Seats along the width. The back is at the top of the plan at rotate 0.',
  category: 'furniture',
  walkway: true,
  settings: [
    { name: 'seats', kind: 'number', default: 3, min: 1, max: 6 },
    { name: 'width', kind: 'length', default: 0, help: 'Leave empty to size it from the seats' },
    len('depth', '3ft'),
    {
      name: 'shape',
      kind: 'choice',
      default: 'straight',
      options: ['straight', 'l-left', 'l-right'],
      help: 'l-left puts a chaise on the left end',
    },
    mat('fabric-grey'),
  ],
  build: (s) => {
    const w = n(s, 'width') || n(s, 'seats') * 2 * FT + FT
    const shape = m(s, 'shape')
    return sofaBody(
      w,
      n(s, 'depth'),
      m(s, 'material'),
      shape === 'l-left' ? 'left' : shape === 'l-right' ? 'right' : 'none',
    )
  },
})

const ARMCHAIR = part({
  type: 'armchair',
  label: 'Armchair',
  group: 'Living',
  category: 'furniture',
  settings: [len('width', '2ft 9in'), len('depth', '2ft 9in'), mat('fabric-linen')],
  build: (s) => sofaBody(n(s, 'width'), n(s, 'depth'), m(s, 'material'), 'none'),
})

const COFFEE = part({
  type: 'coffee-table',
  label: 'Coffee table',
  group: 'Living',
  category: 'furniture',

  settings: [len('width', '3ft 6in'), len('depth', '2ft'), len('height', '1ft 4in'), mat('oak')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    return [
      B(0, 0, h - 1.5 * IN, w, d, 1.5 * IN, m(s, 'material')),
      ...legs(w, d, h - 1.5 * IN, 2 * IN, 2 * IN, m(s, 'material')),
      B(2 * IN, 2 * IN, 4 * IN, w - 4 * IN, d - 4 * IN, IN, m(s, 'material')),
    ]
  },
})

const SIDE = part({
  type: 'side-table',
  label: 'Side table',
  group: 'Living',
  category: 'furniture',
  settings: [len('width', '1ft 6in'), len('depth', '1ft 6in'), len('height', '2ft'), mat('oak')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    return [
      B(0, 0, h - 0.4 * FT, w, d, 0.4 * FT, m(s, 'material')),
      ...legs(w, d, h - 0.4 * FT, 1.5 * IN, IN, m(s, 'material')),
    ]
  },
})

const CONSOLE = part({
  type: 'console',
  label: 'Console table',
  group: 'Living',
  category: 'furniture',
  settings: [len('width', '4ft'), len('depth', '1ft 3in'), len('height', '2ft 9in'), mat('walnut')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    return [
      B(0, 0, h - 2 * IN, w, d, 2 * IN, m(s, 'material')),
      ...legs(w, d, h - 2 * IN, 2 * IN, 0, m(s, 'material')),
      B(0, 0, 4 * IN, w, d, IN, m(s, 'material')),
    ]
  },
})

const TV_WIDTH: Record<string, number> = { '43': 38 * IN, '55': 48.5 * IN, '65': 57 * IN, '75': 66 * IN }

const TV_UNIT = part({
  type: 'tv-unit',
  label: 'TV unit',
  group: 'Living',
  description: 'A low cabinet with a TV above it. The TV faces the front.',
  category: 'furniture',
  walkway: true,
  settings: [
    len('width', '6ft'),
    len('depth', '1ft 6in'),
    len('height', '1ft 6in'),
    {
      name: 'tv',
      kind: 'choice',
      default: '55',
      options: ['none', '43', '55', '65', '75'],
      help: 'Screen size in inches',
    },
    mat('walnut'),
  ],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    const out = [B(0, 0, 0, w, d, h, m(s, 'material'))]
    const tv = m(s, 'tv')
    if (tv !== 'none') {
      const tw = TV_WIDTH[tv]
      out.push(B((w - tw) / 2, 2 * IN, h + 6 * IN, tw, 1.5 * IN, tw * 0.5625, 'screen-black'))
    }
    return out
  },
})

function chair(x: number, y: number, rot: 0 | 90 | 180 | 270, material: string): LocalSolid[] {
  const w = 1.5 * FT
  const seat = 1.5 * FT
  const back = 2 * IN
  // Back away from the table.
  const parts =
    rot === 0
      ? [B(x, y, 0, w, w, seat, material), B(x, y, seat, w, back, 1.3 * FT, material)]
      : rot === 180
        ? [B(x, y, 0, w, w, seat, material), B(x, y + w - back, seat, w, back, 1.3 * FT, material)]
        : rot === 90
          ? [B(x, y, 0, w, w, seat, material), B(x + w - back, y, seat, back, w, 1.3 * FT, material)]
          : [B(x, y, 0, w, w, seat, material), B(x, y, seat, back, w, 1.3 * FT, material)]
  return parts
}

const DINING = part({
  type: 'dining-table',
  label: 'Dining table',
  group: 'Dining',
  description: 'A table with its chairs. Turn chairs off to place chairs yourself.',
  category: 'furniture',
  walkway: true,
  settings: [
    { name: 'seats', kind: 'choice', default: '6', options: ['2', '4', '6', '8'] },
    { name: 'shape', kind: 'choice', default: 'rectangle', options: ['rectangle', 'round'] },
    { name: 'chairs', kind: 'bool', default: true },
    len('width', '0', 'Leave empty to size it from the seats'),
    len('depth', '0', 'Leave empty to size it from the seats'),
    mat('walnut'),
    mat('walnut', 'chair-material'),
  ],
  build: (s) => {
    const seats = Number(m(s, 'seats'))
    const round = m(s, 'shape') === 'round'
    const tm = m(s, 'material')
    const cm = m(s, 'chair-material')
    const h = 2.5 * FT
    const cw = 1.5 * FT
    const gap = 3 * IN
    const sizes: Record<number, [number, number]> = {
      2: [2.5 * FT, 2.5 * FT],
      4: [4 * FT, 3 * FT],
      6: [6 * FT, 3.25 * FT],
      8: [7.5 * FT, 3.5 * FT],
    }
    let [w, d] = sizes[seats] ?? sizes[6]
    if (round) w = d = seats <= 4 ? 3.5 * FT : 4.5 * FT
    w = n(s, 'width') || w
    d = n(s, 'depth') || d
    const ox = s.chairs ? cw + gap : 0
    const oy = s.chairs ? cw + gap : 0
    const out: LocalSolid[] = []
    if (round) {
      out.push(
        C(ox + w / 2, oy + d / 2, h - 2 * IN, w / 2, 2 * IN, tm),
        C(ox + w / 2, oy + d / 2, 0, 3 * IN, h - 2 * IN, tm),
      )
    } else {
      out.push(
        B(ox, oy, h - 2 * IN, w, d, 2 * IN, tm),
        ...legs(w, d, h - 2 * IN, 2.5 * IN, 2 * IN, tm).map(
          (l) => ({ ...l, x: (l as { x: number }).x + ox, y: (l as { y: number }).y + oy }) as LocalSolid,
        ),
      )
    }
    if (s.chairs) {
      const ends = seats >= 6 && !round ? 2 : 0
      const perSide = Math.ceil((seats - ends) / 2)
      const place = (count: number, side: 'top' | 'bottom') => {
        for (let i = 0; i < count; i++) {
          const x = ox + (w / count) * (i + 0.5) - cw / 2
          if (side === 'top') out.push(...chair(x, 0, 0, cm))
          else out.push(...chair(x, oy + d + gap, 180, cm))
        }
      }
      place(perSide, 'top')
      place(seats - ends - perSide, 'bottom')
      if (ends) {
        out.push(...chair(0, oy + d / 2 - cw / 2, 270, cm))
        out.push(...chair(ox + w + gap, oy + d / 2 - cw / 2, 90, cm))
      }
    }
    return out
  },
})

const CHAIR = part({
  type: 'chair',
  label: 'Chair',
  group: 'Dining',
  description: 'At rotate 0 the back is at the top of the plan.',
  category: 'furniture',
  settings: [mat('walnut')],
  build: (s) => chair(0, 0, 0, m(s, 'material')),
})

const BOOKSHELF = part({
  type: 'bookshelf',
  label: 'Bookshelf',
  group: 'Living',
  category: 'furniture',
  walkway: true,
  settings: [
    len('width', '3ft'),
    len('depth', '1ft'),
    len('height', '6ft'),
    { name: 'shelves', kind: 'number', default: 4, min: 1, max: 12 },
    mat('oak'),
  ],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    const t = 0.75 * IN
    const mt = m(s, 'material')
    const out = [
      B(0, 0, 0, t, d, h, mt),
      B(w - t, 0, 0, t, d, h, mt),
      B(0, 0, 0, w, t, h, mt),
      B(0, 0, h - t, w, d, t, mt),
      B(0, 0, 0, w, d, 3 * IN, mt),
    ]
    const k = n(s, 'shelves')
    for (let i = 1; i < k; i++) out.push(B(t, t, (h / k) * i, w - 2 * t, d - t, t, mt))
    return out
  },
})

const RUG = part({
  type: 'rug',
  label: 'Rug',
  group: 'Living',
  category: 'decor',
  settings: [len('width', '8ft'), len('depth', '5ft'), mat('fabric-linen')],
  build: (s) => [B(0, 0, 0, n(s, 'width'), n(s, 'depth'), 8, m(s, 'material'))],
})

const BED_SIZES: Record<string, [number, number]> = {
  single: [3 * FT, 6.25 * FT],
  double: [4.5 * FT, 6.25 * FT],
  queen: [5 * FT, 6.67 * FT],
  king: [6 * FT, 6.67 * FT],
}

const BED = part({
  type: 'bed',
  label: 'Bed',
  group: 'Bedroom',
  description: 'The headboard is at the top of the plan at rotate 0.',
  category: 'furniture',
  walkway: true,
  settings: [
    { name: 'size', kind: 'choice', default: 'queen', options: ['single', 'double', 'queen', 'king'] },
    { name: 'headboard', kind: 'bool', default: true },
    mat('oak'),
    mat('fabric-white', 'bedding'),
  ],
  build: (s) => {
    const [mw, ml] = BED_SIZES[m(s, 'size')] ?? BED_SIZES.queen
    const w = mw + 4 * IN
    const l = ml + 6 * IN
    const fm = m(s, 'material')
    const bd = m(s, 'bedding')
    const out = [B(0, 0, 0, w, l, FT, fm), B(2 * IN, 3 * IN, FT, mw, ml, 8 * IN, bd)]
    if (s.headboard) out.push(B(0, 0, 0, w, 3 * IN, 3.5 * FT, fm))
    const pw = Math.min(mw / 2 - 3 * IN, 2.2 * FT)
    out.push(
      B(mw / 2 - pw - IN, 6 * IN, FT + 8 * IN, pw, 1.4 * FT, 5 * IN, bd),
      B(mw / 2 + 5 * IN, 6 * IN, FT + 8 * IN, pw, 1.4 * FT, 5 * IN, bd),
    )
    out.push(B(2 * IN, l - 2.4 * FT, FT + 8 * IN, mw, 1.8 * FT, 1.5 * IN, 'fabric-sage'))
    return out
  },
})

const WARDROBE = part({
  type: 'wardrobe',
  label: 'Wardrobe',
  group: 'Bedroom',
  description: 'Doors open toward the bottom of the plan at rotate 0.',
  category: 'furniture',
  walkway: true,
  settings: [
    len('width', '6ft'),
    len('depth', '2ft'),
    len('height', '7ft'),
    { name: 'doors', kind: 'number', default: 0, help: 'Leave 0 for one door per 2 ft' },
    mat('oak'),
  ],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    const doors = n(s, 'doors') || Math.max(1, Math.round(w / (2 * FT)))
    const out = [B(0, 0, 0, w, d - IN, h, m(s, 'material'))]
    for (let i = 0; i < doors; i++) {
      const dw = w / doors
      out.push(B(i * dw + 0.15 * IN, d - IN, 2 * IN, dw - 0.3 * IN, IN, h - 4 * IN, m(s, 'material')))
      out.push(B(i * dw + (i % 2 ? 2 * IN : dw - 3 * IN), d, h * 0.45, IN, 0.6 * IN, 1.2 * FT, 'metal-black'))
    }
    return out
  },
})

const DESK = part({
  type: 'desk',
  label: 'Desk',
  group: 'Work',
  category: 'furniture',
  walkway: true,
  settings: [len('width', '4ft'), len('depth', '2ft'), len('height', '2ft 6in'), mat('oak')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    const mt = m(s, 'material')
    return [
      B(0, 0, h - 1.25 * IN, w, d, 1.25 * IN, mt),
      B(0, 0, 0, IN, d, h, mt),
      B(w - IN, 0, 0, IN, d, h, mt),
      B(IN, 0, h - 8 * IN, w - 2 * IN, IN, 7 * IN, mt),
    ]
  },
})

const DRESSER = part({
  type: 'dresser',
  label: 'Dresser',
  group: 'Bedroom',
  category: 'furniture',
  walkway: true,
  settings: [len('width', '4ft'), len('depth', '1ft 6in'), len('height', '2ft 9in'), mat('walnut')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    const out = [
      B(0, 0, 3 * IN, w, d, h - 3 * IN, m(s, 'material')),
      ...legs(w, d, 3 * IN, 2 * IN, IN, m(s, 'material')),
    ]
    for (let i = 0; i < 3; i++)
      out.push(
        B(w / 2 - 3 * IN, d, 3 * IN + ((h - 3 * IN) / 3) * (i + 0.5), 6 * IN, 0.6 * IN, 0.6 * IN, 'brass'),
      )
    return out
  },
})

const COUNTER = part({
  type: 'counter',
  label: 'Kitchen counter',
  group: 'Kitchen',
  description: 'Base cabinets with a top. Straight runs along the back; l and u add runs down the sides.',
  category: 'fixture',
  walkway: true,
  settings: [
    len('length', '8ft'),
    len('depth', '2ft'),
    len('height', '3ft'),
    { name: 'shape', kind: 'choice', default: 'straight', options: ['straight', 'l-left', 'l-right', 'u'] },
    len('return', '6ft', 'Length of the side runs for l and u shapes'),
    mat('laminate-white'),
    mat('granite-black', 'top'),
  ],
  build: (s) => {
    const [L, D, H, R] = [n(s, 'length'), n(s, 'depth'), n(s, 'height'), n(s, 'return')]
    const cab = m(s, 'material')
    const top = m(s, 'top')
    const kick = 4 * IN
    const run = (x: number, y: number, w: number, d: number) => [
      B(x + 2 * IN, y + 2 * IN, 0, w - 4 * IN, d - 4 * IN, kick, 'wood-dark'),
      B(x, y, kick, w, d - IN, H - kick - 1.5 * IN, cab),
      B(x, y, H - 1.5 * IN, w, d, 1.5 * IN, top),
    ]
    const out = run(0, 0, L, D)
    const shape = m(s, 'shape')
    if (shape === 'l-left' || shape === 'u') out.push(...run(0, D, D, R - D))
    if (shape === 'l-right' || shape === 'u') out.push(...run(L - D, D, D, R - D))
    return out
  },
})

const WALL_CABINET = part({
  type: 'wall-cabinet',
  label: 'Wall cabinet',
  group: 'Kitchen',
  description: 'Hangs on the wall. mount is the height of its bottom.',
  category: 'fixture',
  settings: [
    len('width', '4ft'),
    len('depth', '1ft 1in'),
    len('height', '2ft 4in'),
    len('mount', '4ft 6in'),
    mat('laminate-white'),
  ],
  build: (s) => [B(0, 0, n(s, 'mount'), n(s, 'width'), n(s, 'depth'), n(s, 'height'), m(s, 'material'))],
})

const SINK = part({
  type: 'sink',
  label: 'Sink',
  group: 'Kitchen',
  description: 'Sits on a counter. top is the counter height.',
  category: 'fixture',
  settings: [len('width', '2ft 6in'), len('depth', '1ft 8in'), len('top', '3ft'), mat('steel')],
  build: (s) => {
    const [w, d, t] = [n(s, 'width'), n(s, 'depth'), n(s, 'top')]
    return [
      B(0, 0, t, w, d, 0.4 * IN, m(s, 'material')),
      B(2 * IN, 3 * IN, t + 0.2 * IN, w - 4 * IN, d - 5 * IN, 0.4 * IN, 'screen-black'),
      C(w / 2, 1.5 * IN, t, IN, FT, m(s, 'material')),
      B(w / 2 - 0.5 * IN, 1.5 * IN, t + FT - IN, IN, 6 * IN, IN, m(s, 'material')),
    ]
  },
})

const HOB = part({
  type: 'hob',
  label: 'Hob',
  group: 'Kitchen',
  description: 'Sits on a counter. top is the counter height.',
  category: 'fixture',
  settings: [
    len('width', '2ft 6in'),
    len('depth', '1ft 8in'),
    len('top', '3ft'),
    { name: 'burners', kind: 'number', default: 4, min: 1, max: 6 },
  ],
  build: (s) => {
    const [w, d, t] = [n(s, 'width'), n(s, 'depth'), n(s, 'top')]
    const out = [B(0, 0, t, w, d, 0.5 * IN, 'screen-black')]
    const k = n(s, 'burners')
    const cols = Math.ceil(k / 2)
    for (let i = 0; i < k; i++)
      out.push(
        C(
          (w / cols) * ((i % cols) + 0.5),
          (d / 2) * (Math.floor(i / cols) + 0.5),
          t + 0.5 * IN,
          3 * IN,
          0.4 * IN,
          'metal-black',
        ),
      )
    return out
  },
})

const FRIDGE = part({
  type: 'fridge',
  label: 'Fridge',
  group: 'Kitchen',
  category: 'fixture',
  walkway: true,
  settings: [len('width', '3ft'), len('depth', '2ft 4in'), len('height', '6ft'), mat('steel')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    return [
      B(0, 0, 0, w, d - IN, h, m(s, 'material')),
      B(0, d - IN, 2 * IN, w / 2 - 0.2 * IN, IN, h - 4 * IN, m(s, 'material')),
      B(w / 2 + 0.2 * IN, d - IN, 2 * IN, w / 2 - 0.2 * IN, IN, h - 4 * IN, m(s, 'material')),
    ]
  },
})

const TOILET = part({
  type: 'toilet',
  label: 'Toilet',
  group: 'Bath',
  description: 'The cistern is at the top of the plan at rotate 0.',
  category: 'fixture',
  settings: [
    { name: 'style', kind: 'choice', default: 'wall-hung', options: ['wall-hung', 'floor'] },
    mat('porcelain'),
  ],
  build: (s) => {
    const mt = m(s, 'material')
    const hung = m(s, 'style') === 'wall-hung'
    return [
      B(0, 0, 0, 1.5 * FT, 5 * IN, hung ? 3.2 * FT : 2.6 * FT, hung ? 'tile-white' : mt),
      B(1.5 * IN, 5 * IN, hung ? 0.8 * FT : 0, 1.25 * FT, 1.75 * FT, hung ? 0.6 * FT : 1.35 * FT, mt),
    ]
  },
})

const BASIN = part({
  type: 'basin',
  label: 'Basin',
  group: 'Bath',
  category: 'fixture',
  settings: [
    len('width', '2ft'),
    len('depth', '1ft 6in'),
    { name: 'vanity', kind: 'bool', default: true },
    mat('granite-black', 'top'),
  ],
  build: (s) => {
    const [w, d] = [n(s, 'width'), n(s, 'depth')]
    const top = 2.7 * FT
    const out = [
      B(0, 0, top - 2 * IN, w, d, 2 * IN, m(s, 'top')),
      B(w / 2 - 7 * IN, d / 2 - 6 * IN, top, 14 * IN, 12 * IN, 5 * IN, 'porcelain'),
      C(w / 2, 2 * IN, top, 0.75 * IN, 8 * IN, 'steel'),
    ]
    if (s.vanity) out.push(B(0, 0, 0.7 * FT, w, d - IN, top - 0.7 * FT - 2 * IN, 'wood-dark'))
    return out
  },
})

const SHOWER = part({
  type: 'shower',
  label: 'Shower',
  group: 'Bath',
  description: 'A shower area with a glass panel at the front.',
  category: 'fixture',
  settings: [len('width', '3ft'), len('depth', '3ft'), { name: 'glass', kind: 'bool', default: true }],
  build: (s) => {
    const [w, d] = [n(s, 'width'), n(s, 'depth')]
    const out = [
      B(0, 0, 0, w, d, IN, 'tile-grey'),
      C(w / 2, 3 * IN, 6.5 * FT, 4 * IN, 0.5 * IN, 'steel'),
      B(w / 2 - 0.5 * IN, 0, 6.5 * FT + 0.5 * IN, IN, 3 * IN, IN, 'steel'),
    ]
    if (s.glass) out.push(B(0, d - 0.4 * IN, IN, w * 0.6, 0.4 * IN, 6.5 * FT, 'glass'))
    return out
  },
})

const TUB = part({
  type: 'tub',
  label: 'Bathtub',
  group: 'Bath',
  category: 'fixture',
  walkway: true,
  settings: [len('width', '5ft'), len('depth', '2ft 6in'), len('height', '1ft 9in'), mat('porcelain')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    const t = 3 * IN
    const mt = m(s, 'material')
    return [
      B(0, 0, 0, w, d, 3 * IN, mt),
      B(0, 0, 0, w, t, h, mt),
      B(0, d - t, 0, w, t, h, mt),
      B(0, 0, 0, t, d, h, mt),
      B(w - t, 0, 0, t, d, h, mt),
      B(t, t, 3 * IN, w - 2 * t, d - 2 * t, 0.5 * IN, 'tile-blue'),
    ]
  },
})

const WASHER = part({
  type: 'washer',
  label: 'Washing machine',
  group: 'Bath',
  category: 'fixture',
  settings: [len('width', '2ft'), len('depth', '2ft'), len('height', '2ft 9in'), mat('porcelain')],
  build: (s) => {
    const [w, d, h] = [n(s, 'width'), n(s, 'depth'), n(s, 'height')]
    return [
      B(0, 0, 0, w, d - IN, h, m(s, 'material')),
      B(w / 2 - 6 * IN, d - IN, h * 0.25, 12 * IN, IN, 12 * IN, 'screen-black'),
    ]
  },
})

const PLANT_SIZE: Record<string, [number, number]> = {
  small: [0.8 * FT, 1.6 * FT],
  medium: [1.1 * FT, 3 * FT],
  large: [1.5 * FT, 5 * FT],
}

const PLANT = part({
  type: 'plant',
  label: 'Plant',
  group: 'Extras',
  category: 'decor',
  settings: [
    { name: 'size', kind: 'choice', default: 'medium', options: ['small', 'medium', 'large'] },
    mat('tile-terracotta', 'pot'),
  ],
  build: (s) => {
    const [pot, h] = PLANT_SIZE[m(s, 'size')] ?? PLANT_SIZE.medium
    const r = pot / 2
    return [
      C(r, r, 0, r * 0.85, pot * 0.9, m(s, 'pot')),
      C(r, r, pot * 0.9, r * 1.3, h - pot * 0.9, 'plant-green'),
    ]
  },
})

const LAMP = part({
  type: 'lamp',
  label: 'Floor lamp',
  group: 'Extras',
  category: 'decor',
  settings: [len('height', '5ft'), mat('brass')],
  build: (s) => {
    const h = n(s, 'height')
    return [
      C(6 * IN, 6 * IN, 0, 5 * IN, IN, m(s, 'material')),
      C(6 * IN, 6 * IN, IN, 0.5 * IN, h - 10 * IN, m(s, 'material')),
      C(6 * IN, 6 * IN, h - 10 * IN, 7 * IN, 10 * IN, 'fabric-linen'),
    ]
  },
})

const PENDANT = part({
  type: 'pendant',
  label: 'Pendant light',
  group: 'Extras',
  description: 'Hangs from the ceiling. drop is how far the bottom of the shade is below the ceiling.',
  category: 'decor',
  settings: [
    len('diameter', '1ft 2in'),
    len('drop', '3ft'),
    { name: 'count', kind: 'number', default: 1, min: 1, max: 6 },
    len('spacing', '1ft 8in'),
    mat('brass'),
  ],
  build: (s, ceiling) => {
    const r = n(s, 'diameter') / 2
    const bottom = ceiling - n(s, 'drop')
    const out: LocalSolid[] = []
    for (let i = 0; i < n(s, 'count'); i++) {
      const x = r + i * n(s, 'spacing')
      out.push(
        C(x, r, bottom, r, 7 * IN, m(s, 'material')),
        C(x, r, bottom + 7 * IN, 0.2 * IN, ceiling - bottom - 7 * IN, 'metal-black'),
      )
    }
    return out
  },
})

const CURTAIN = part({
  type: 'curtain',
  label: 'Curtain',
  group: 'Extras',
  description: 'A pair of drawn-back curtains. Place it just inside a window, back toward the wall.',
  category: 'decor',
  settings: [len('width', '6ft'), len('height', '8ft'), mat('fabric-linen')],
  build: (s) => {
    const [w, h] = [n(s, 'width'), n(s, 'height')]
    const panel = Math.min(w * 0.22, 1.4 * FT)
    return [
      B(0, 0, 0, panel, 5 * IN, h, m(s, 'material')),
      B(w - panel, 0, 0, panel, 5 * IN, h, m(s, 'material')),
      C(0, 2 * IN, h, 0.6 * IN, 1, 'metal-black'),
      B(0, IN, h, w, IN, IN, 'metal-black'),
    ]
  },
})

export const HOMES_TYPES: PartType[] = [
  SOFA,
  ARMCHAIR,
  COFFEE,
  SIDE,
  CONSOLE,
  TV_UNIT,
  BOOKSHELF,
  RUG,
  DINING,
  CHAIR,
  BED,
  WARDROBE,
  DRESSER,
  DESK,
  COUNTER,
  WALL_CABINET,
  SINK,
  HOB,
  FRIDGE,
  TOILET,
  BASIN,
  SHOWER,
  TUB,
  WASHER,
  PLANT,
  LAMP,
  PENDANT,
  CURTAIN,
]

export const HOMES_MATERIALS: Material[] = [
  { name: 'paint-white', label: 'White paint', color: '#F6F5F1', finish: 'paint' },
  { name: 'paint-sage', label: 'Sage paint', color: '#A9B8A0', finish: 'paint' },
  { name: 'paint-clay', label: 'Clay paint', color: '#C9A58C', finish: 'paint' },
  { name: 'paint-slate', label: 'Slate blue paint', color: '#7D8C99', finish: 'paint' },
  { name: 'paint-charcoal', label: 'Charcoal paint', color: '#3D4245', finish: 'paint' },
  { name: 'oak-light', label: 'Light oak', color: '#E3CDA9', finish: 'wood' },
  { name: 'walnut', label: 'Walnut', color: '#8A6A4D', finish: 'wood' },
  { name: 'teak', label: 'Teak', color: '#A0723F', finish: 'wood' },
  { name: 'ash', label: 'Ash', color: '#E8DCC6', finish: 'wood' },
  { name: 'wood-dark', label: 'Dark wood', color: '#5A4636', finish: 'wood' },
  { name: 'tile-white', label: 'White tile', color: '#EDEDE8', finish: 'tile' },
  { name: 'tile-grey', label: 'Grey tile', color: '#C9CDCB', finish: 'tile' },
  { name: 'tile-vitrified', label: 'Vitrified tile', color: '#E4DDD0', finish: 'tile' },
  { name: 'tile-terracotta', label: 'Terracotta', color: '#B5725A', finish: 'tile' },
  { name: 'tile-blue', label: 'Blue tile', color: '#9FB7C2', finish: 'tile' },
  { name: 'marble-white', label: 'White marble', color: '#EEEBE5', finish: 'stone', roughness: 0.35 },
  { name: 'granite-black', label: 'Black granite', color: '#2E3032', finish: 'stone', roughness: 0.4 },
  { name: 'granite-grey', label: 'Grey granite', color: '#8C8C88', finish: 'stone' },
  { name: 'concrete', label: 'Concrete', color: '#B9B6AE', finish: 'stone' },
  { name: 'fabric-grey', label: 'Grey fabric', color: '#7C8C8A', finish: 'fabric' },
  { name: 'fabric-linen', label: 'Linen', color: '#E9E3D4', finish: 'fabric' },
  { name: 'fabric-white', label: 'White bedding', color: '#F6F3EC', finish: 'fabric' },
  { name: 'fabric-navy', label: 'Navy fabric', color: '#33415C', finish: 'fabric' },
  { name: 'fabric-mustard', label: 'Mustard fabric', color: '#C9A74E', finish: 'fabric' },
  { name: 'fabric-rust', label: 'Rust fabric', color: '#A85F45', finish: 'fabric' },
  { name: 'fabric-sage', label: 'Sage fabric', color: '#8FA7A1', finish: 'fabric' },
  { name: 'steel', label: 'Steel', color: '#C8CCCB', finish: 'metal', metalness: 0.5, roughness: 0.35 },
  { name: 'brass', label: 'Brass', color: '#C2A15E', finish: 'metal', metalness: 0.5, roughness: 0.4 },
  { name: 'porcelain', label: 'Porcelain', color: '#F4F6F6', finish: 'plain', roughness: 0.3 },
  { name: 'laminate-white', label: 'White laminate', color: '#F1EFEA', finish: 'plain' },
  { name: 'screen-black', label: 'Screen black', color: '#1F2326', finish: 'plain', roughness: 0.25 },
  { name: 'plant-green', label: 'Leaves', color: '#6E9A6B', finish: 'plain' },
  { name: 'mirror', label: 'Mirror', color: '#D5E1E3', finish: 'glass', metalness: 0.6, roughness: 0.05 },
]
