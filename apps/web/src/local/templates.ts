// The same starting points the desktop app offers, bundled into the page for the browser-only build.
import type { FolderStore } from './store'

const dir = '../../../../packages/server/templates/'
const markups = import.meta.glob<string>('../../../../packages/server/templates/*.makeroom', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const pictures = import.meta.glob<string>('../../../../packages/server/templates/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
})
const file = (name: string) => markups[`${dir}${name}.makeroom`]
const pic = (name: string) => pictures[`${dir}${name}.png`]

export interface Template {
  id: string
  label: string
  note: string
  group: 'start' | 'homes' | 'rooms' | 'work' | 'things'
  markup: string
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

export const TEMPLATES: Template[] = [
  { id: 'blank', label: 'Blank', note: 'An empty canvas', group: 'start', markup: blank },
  {
    id: 'studio',
    label: 'Studio',
    note: '254 sq ft',
    group: 'homes',
    markup: file('studio'),
    thumb: pic('studio'),
  },
  {
    id: '1bhk',
    label: '1 bedroom flat',
    note: '620 sq ft',
    group: 'homes',
    markup: file('1bhk'),
    thumb: pic('1bhk'),
  },
  {
    id: '2bhk',
    label: '2 bedroom flat',
    note: '806 sq ft',
    group: 'homes',
    markup: file('2bhk'),
    thumb: pic('2bhk'),
  },
  {
    id: '3bhk',
    label: '3 bedroom flat',
    note: '1,260 sq ft',
    group: 'homes',
    markup: file('3bhk'),
    thumb: pic('3bhk'),
  },
  {
    id: 'house',
    label: '4 bedroom house',
    note: '2,110 sq ft, one floor',
    group: 'homes',
    markup: file('house'),
    thumb: pic('house'),
  },
  {
    id: 'empty-room',
    label: 'One room',
    note: '12 × 14 ft',
    group: 'rooms',
    markup: emptyRoom,
    thumb: pic('one-room'),
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    note: '12 × 14 ft',
    group: 'rooms',
    markup: file('kitchen'),
    thumb: pic('kitchen'),
  },
  {
    id: 'bathroom',
    label: 'Bathroom',
    note: '6 × 9 ft',
    group: 'rooms',
    markup: file('bathroom'),
    thumb: pic('bathroom'),
  },
  {
    id: 'home-office',
    label: 'Home office',
    note: '10 × 12 ft',
    group: 'rooms',
    markup: file('home-office'),
    thumb: pic('home-office'),
  },
  {
    id: 'office',
    label: 'Small office',
    note: '1,800 sq ft, 12 desks',
    group: 'work',
    markup: file('office'),
    thumb: pic('office'),
  },
  {
    id: 'cafe',
    label: 'Café',
    note: '900 sq ft, 24 seats',
    group: 'work',
    markup: file('cafe'),
    thumb: pic('cafe'),
  },
  { id: 'shop', label: 'Shop', note: '1,100 sq ft', group: 'work', markup: file('shop'), thumb: pic('shop') },
  {
    id: 'bookshelf',
    label: 'Bookshelf',
    note: 'Width, height, shelves',
    group: 'things',
    markup: file('bookshelf'),
    thumb: pic('bookshelf'),
  },
  {
    id: 'wardrobe',
    label: 'Fitted wardrobe',
    note: 'Width, bays, drawers',
    group: 'things',
    markup: file('wardrobe'),
    thumb: pic('wardrobe'),
  },
  {
    id: 'deck',
    label: 'Deck with a pergola',
    note: '12 × 16 ft, outdoors',
    group: 'things',
    markup: file('deck'),
    thumb: pic('deck'),
  },
]

/** A newly picked, empty folder gets two samples: a flat, and something that isn't a home. */
export async function seedSamples(store: FolderStore): Promise<void> {
  if ((await store.list()).length) return
  for (const [name, markup, thumb] of [
    ['2BHK apartment', file('2bhk'), pic('2bhk')],
    ['Bookshelf', file('bookshelf'), pic('bookshelf')],
  ]) {
    const made = await store.create(name, markup)
    try {
      await store.writeThumb(made, await (await fetch(thumb)).blob())
    } catch {}
  }
}
