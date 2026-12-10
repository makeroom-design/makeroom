// Starting points on the Home screen: homes, single rooms, places of work, and things built from shapes.
// Each is a plain .makeroom file in the templates folder, with a picture next to it.

import { existsSync, readFileSync } from 'node:fs'
import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { FileStore } from './store.ts'

export interface Template {
  id: string
  label: string
  note: string
  /** Which kind it is on Home: a home, a single room, a place of work, or a thing built from shapes. */
  group: 'start' | 'homes' | 'rooms' | 'work' | 'things'
  markup: string
  /** The picture shown on Home: a file next to the template. */
  thumb?: string
}

const blank = `<makeroom-design units="ft" ceiling="10ft">
</makeroom-design>
`

const emptyRoom = `<makeroom-design units="ft" ceiling="10ft">
  <makeroom-room id="room1" name="Room" x="0" y="0" width="12ft" depth="14ft"></makeroom-room>
  <makeroom-wall id="w1" x1="0" y1="0" x2="12ft" y2="0">
    <makeroom-window id="win1" offset="4ft" width="4ft"></makeroom-window>
  </makeroom-wall>
  <makeroom-wall id="w2" x1="12ft" y1="0" x2="12ft" y2="14ft"></makeroom-wall>
  <makeroom-wall id="w3" x1="12ft" y1="14ft" x2="0" y2="14ft">
    <makeroom-door id="d1" offset="1ft" width="3ft"></makeroom-door>
  </makeroom-wall>
  <makeroom-wall id="w4" x1="0" y1="14ft" x2="0" y2="0"></makeroom-wall>
</makeroom-design>
`

// From source the templates sit one folder up. The desktop app says where it keeps them.
const TEMPLATE_DIR = process.env.MAKEROOM_TEMPLATES
  ? pathToFileURL(`${process.env.MAKEROOM_TEMPLATES}/`)
  : new URL('../templates/', import.meta.url)
const file = (name: string) => readFileSync(new URL(name, TEMPLATE_DIR), 'utf8')

export const TEMPLATES: Template[] = [
  { id: 'blank', label: 'Blank', note: 'An empty canvas', group: 'start', markup: blank },
  {
    id: 'studio',
    label: 'Studio',
    note: '254 sq ft',
    group: 'homes',
    markup: file('studio.makeroom'),
    thumb: 'studio.png',
  },
  {
    id: '1bhk',
    label: '1 bedroom flat',
    note: '620 sq ft',
    group: 'homes',
    markup: file('1bhk.makeroom'),
    thumb: '1bhk.png',
  },
  {
    id: '2bhk',
    label: '2 bedroom flat',
    note: '806 sq ft',
    group: 'homes',
    markup: file('2bhk.makeroom'),
    thumb: '2bhk.png',
  },
  {
    id: '3bhk',
    label: '3 bedroom flat',
    note: '1,260 sq ft',
    group: 'homes',
    markup: file('3bhk.makeroom'),
    thumb: '3bhk.png',
  },
  {
    id: 'house',
    label: '4 bedroom house',
    note: '2,110 sq ft, one floor',
    group: 'homes',
    markup: file('house.makeroom'),
    thumb: 'house.png',
  },
  {
    id: 'empty-room',
    label: 'One room',
    note: '12 × 14 ft',
    group: 'rooms',
    markup: emptyRoom,
    thumb: 'one-room.png',
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    note: '12 × 14 ft',
    group: 'rooms',
    markup: file('kitchen.makeroom'),
    thumb: 'kitchen.png',
  },
  {
    id: 'bathroom',
    label: 'Bathroom',
    note: '6 × 9 ft',
    group: 'rooms',
    markup: file('bathroom.makeroom'),
    thumb: 'bathroom.png',
  },
  {
    id: 'home-office',
    label: 'Home office',
    note: '10 × 12 ft',
    group: 'rooms',
    markup: file('home-office.makeroom'),
    thumb: 'home-office.png',
  },
  {
    id: 'office',
    label: 'Small office',
    note: '1,800 sq ft, 12 desks',
    group: 'work',
    markup: file('office.makeroom'),
    thumb: 'office.png',
  },
  {
    id: 'cafe',
    label: 'Café',
    note: '900 sq ft, 24 seats',
    group: 'work',
    markup: file('cafe.makeroom'),
    thumb: 'cafe.png',
  },
  {
    id: 'shop',
    label: 'Shop',
    note: '1,100 sq ft',
    group: 'work',
    markup: file('shop.makeroom'),
    thumb: 'shop.png',
  },
  {
    id: 'bookshelf',
    label: 'Bookshelf',
    note: 'Width, height, shelves',
    group: 'things',
    markup: file('bookshelf.makeroom'),
    thumb: 'bookshelf.png',
  },
  {
    id: 'wardrobe',
    label: 'Fitted wardrobe',
    note: 'Width, bays, drawers',
    group: 'things',
    markup: file('wardrobe.makeroom'),
    thumb: 'wardrobe.png',
  },
  {
    id: 'deck',
    label: 'Deck with a pergola',
    note: '12 × 16 ft, outdoors',
    group: 'things',
    markup: file('deck.makeroom'),
    thumb: 'deck.png',
  },
]

/** The picture for a built-in template, if it has one. */
export function templateThumb(id: string): Buffer | null {
  const name = TEMPLATES.find((t) => t.id === id)?.thumb
  if (!name) return null
  try {
    return readFileSync(new URL(name, TEMPLATE_DIR))
  } catch {
    return null
  }
}

/** The first time Make Room opens an empty folder, put two samples in it: a flat, and something that isn't a home. */
export async function seedSamples(store: FileStore): Promise<void> {
  const marker = join(store.dir, '.seeded')
  if (existsSync(marker)) return
  await store.adopt()
  const any = (await readdir(store.dir)).some((f) => f.endsWith('.makeroom'))
  if (!any) {
    for (const [name, base] of [
      ['2BHK apartment', '2bhk'],
      ['Bookshelf', 'bookshelf'],
    ]) {
      const made = await store.create(name, file(`${base}.makeroom`))
      await store.writeThumb(made, readFileSync(new URL(`${base}.png`, TEMPLATE_DIR)))
    }
  }
  await writeFile(marker, new Date().toISOString())
}
