import { describe, expect, test } from 'vitest'
import {
  createNode,
  deleteNode,
  emptyDoc,
  findNode,
  parseFragment,
  parseMakeRoom,
  serializeMakeRoom,
  updateNode,
} from '../src/index.ts'

const SAMPLE = `<makeroom-design units="ft" ceiling="10ft">
  <!-- the kitchen -->
  <makeroom-room id="kitchen" name="Kitchen" x="0" y="0" width="12ft" depth="10ft">
    <makeroom-wall id="w2" x1="0" y1="0" x2="12ft" y2="0">
      <makeroom-door offset="4in" width="3ft"></makeroom-door>
    </makeroom-wall>
    <makeroom-box x="4ft" y="3ft" width='2ft' height="3ft" material="oak" />
  </makeroom-room>
</makeroom-design>
`

describe('markup', () => {
  test('parses tags, nesting and attributes', () => {
    const doc = parseMakeRoom(SAMPLE)
    expect(doc.root.attrs).toEqual({ units: 'ft', ceiling: '10ft' })
    const room = findNode(doc, 'kitchen')!
    expect(room.type).toBe('room')
    expect(room.attrs.name).toBe('Kitchen')
    expect(room.children.map((c) => c.type)).toEqual(['wall', 'box'])
    const wall = findNode(doc, 'w2')!
    expect(wall.children[0].type).toBe('door')
    expect(wall.children[0].id).toBe('d1')
    expect(room.children[1].attrs.width).toBe('2ft')
  })

  test('round-trips through text', () => {
    const doc = parseMakeRoom(SAMPLE)
    const text = serializeMakeRoom(doc)
    expect(parseMakeRoom(text)).toEqual(doc)
    expect(text).toContain('<makeroom-door id="d1" offset="4in" width="3ft"></makeroom-door>')
  })

  test('escapes attribute values', () => {
    const doc = emptyDoc()
    createNode(doc, { type: 'box', id: 'b', attrs: { name: 'Tom & "Jerry" <3' } })
    expect(parseMakeRoom(serializeMakeRoom(doc))).toEqual(doc)
  })

  test('reports clear errors', () => {
    expect(() => parseMakeRoom('<makeroom-design><makeroom-room></makeroom-design>')).toThrow(/Line 1/)
    expect(() => parseMakeRoom('<makeroom-design><div></div></makeroom-design>')).toThrow(
      /isn't a Make Room tag/,
    )
    expect(() =>
      parseMakeRoom(
        '<makeroom-design><makeroom-box id="a"></makeroom-box><makeroom-box id="a"></makeroom-box></makeroom-design>',
      ),
    ).toThrow(/twice/)
  })

  test('reads recipe types', () => {
    const doc = parseMakeRoom(`<makeroom-design>
  <makeroom-type name="bunk-bed" label="Bunk bed">
    <makeroom-setting name="width" kind="length" default="3ft"></makeroom-setting>
    <makeroom-box x="0" y="0" z="0" w="width" d="6ft" h="1ft"></makeroom-box>
  </makeroom-type>
</makeroom-design>`)
    expect(doc.types[0].name).toBe('bunk-bed')
    expect(doc.types[0].settings[0].name).toBe('width')
    expect(doc.types[0].shapes[0].kind).toBe('box')
    expect(parseMakeRoom(serializeMakeRoom(doc))).toEqual(doc)
  })

  test('fragments', () => {
    expect(parseFragment('<makeroom-sofa x="3ft"><makeroom-box></makeroom-box></makeroom-sofa>')).toEqual([
      {
        type: 'sofa',
        id: undefined,
        attrs: { x: '3ft' },
        children: [{ type: 'box', id: undefined, attrs: {}, children: [] }],
      },
    ])
  })
})

describe('editing', () => {
  test('create, update, move and delete', () => {
    const doc = emptyDoc()
    const [room] = createNode(doc, { type: 'room', attrs: { name: 'Bedroom', width: '12ft' } })
    const ids = createNode(doc, { type: 'wall', children: [{ type: 'door' }, { type: 'window' }] })
    expect(ids).toEqual(['w1', 'd1', 'win1'])
    updateNode(doc, 'w1', { x2: '12ft', height: null }, { parent: room })
    expect(findNode(doc, room)!.children[0].id).toBe('w1')
    updateNode(doc, room, { name: null })
    expect(findNode(doc, room)!.attrs.name).toBeUndefined()
    deleteNode(doc, 'w1')
    expect(findNode(doc, 'd1')).toBeUndefined()
    expect(() => updateNode(doc, room, {}, { parent: room })).toThrow(/inside itself/)
    expect(() => createNode(doc, { type: 'box', id: room })).toThrow(/already used/)
  })
})

test('a design written with the old shape- tags opens and is saved with the new ones', () => {
  const doc = parseMakeRoom('<shape-design units="ft"><shape-box id="b" w="2ft"></shape-box></shape-design>')
  const text = serializeMakeRoom(doc)
  expect(text).toContain('<makeroom-box id="b"')
  expect(text).not.toContain('shape-')
})
