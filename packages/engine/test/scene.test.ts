import { describe, expect, test } from 'vitest'
import {
  buildScene,
  coreRegistry,
  findParts,
  MM,
  measure,
  type PartType,
  parseMakeRoom,
  runChecks,
} from '../src/index.ts'

const FT = MM.ft

// A walkway-sized test part, like a pack's table.
const TABLE: PartType = {
  type: 'table',
  label: 'Table',
  group: 'Test',
  category: 'furniture',
  placement: 'center',
  walkway: true,
  settings: [
    { name: 'width', kind: 'length', default: '6ft' },
    { name: 'depth', kind: 'length', default: '3ft' },
  ],
  build: ({ s }) => [
    {
      kind: 'box',
      x: -(s.width as number) / 2,
      y: -(s.depth as number) / 2,
      z: 0,
      w: s.width as number,
      d: s.depth as number,
      h: 750,
      material: 'oak',
    },
  ],
}
const registry = coreRegistry().register(TABLE)

const design = (inner: string) =>
  parseMakeRoom(`<makeroom-design units="ft" ceiling="10ft">${inner}</makeroom-design>`)

describe('scene', () => {
  test('walls with a door and a window become cut boxes, a door leaf and glass', () => {
    const scene = buildScene(
      design(`<makeroom-wall id="w" x1="0" y1="0" x2="12ft" y2="0">
        <makeroom-door id="d" offset="1ft" width="3ft"></makeroom-door>
        <makeroom-window id="win" offset="6ft" width="4ft"></makeroom-window>
      </makeroom-wall>`),
      registry,
    )
    expect(scene.errors).toEqual([])
    const wallBoxes = scene.solids.filter((s) => s.nodeId === 'w')
    expect(wallBoxes.length).toBeGreaterThan(2)
    expect(scene.solids.some((s) => s.nodeId === 'd')).toBe(true)
    expect(scene.solids.filter((s) => s.nodeId === 'win' && s.material === 'glass')).toHaveLength(1)
    expect(scene.walls[0].openings.map((o) => o.type)).toEqual(['door', 'window'])
    expect(scene.walls[0].height).toBeCloseTo(10 * FT)
    // Volume check: wall minus the door and window cuts.
    const vol = wallBoxes.reduce((v, s) => v + (s.kind === 'box' ? s.w * s.d * s.h : 0), 0)
    const t = 4.5 * MM.in
    const expected = t * (12 * FT * 10 * FT - 3 * FT * 7 * FT - 4 * FT * 4 * FT)
    expect(vol).toBeCloseTo(expected, -3)
  })

  test('parts inside rooms are placed from the room corner and rotate around their center', () => {
    const scene = buildScene(
      design(`<makeroom-room id="r" name="Living" x="10ft" y="5ft" width="20ft" depth="16ft">
        <makeroom-table id="t" x="4ft" y="3ft" rotate="90"></makeroom-table>
      </makeroom-room>`),
      registry,
    )
    const t = scene.parts.get('t')!
    expect(t.roomId).toBe('r')
    expect(t.footprint!.cx).toBeCloseTo(14 * FT)
    expect(t.footprint!.cy).toBeCloseTo(8 * FT)
    expect(t.footprint!.rot).toBeCloseTo(Math.PI / 2)
    expect(scene.rooms[0].area).toBeCloseTo(320 * FT * FT)
    expect(measure(scene, 'r').area).toBe('320 sq ft')
  })

  test('unknown types and bad values are reported, not fatal', () => {
    const scene = buildScene(
      design(`<makeroom-sofa id="s"></makeroom-sofa><makeroom-box id="b" width="huge"></makeroom-box>`),
      registry,
    )
    expect(scene.errors.map((e) => e.id)).toEqual(['s', 'b'])
    expect(scene.parts.get('b')!.footprint!.w).toBeCloseTo(2 * FT)
  })

  test('find by type, name and room', () => {
    const scene = buildScene(
      design(
        `<makeroom-room id="k" name="Kitchen" width="10ft" depth="10ft"><makeroom-box id="b1" name="Island" x="5ft" y="5ft"></makeroom-box></makeroom-room><makeroom-box id="b2" x="30ft"></makeroom-box>`,
      ),
      registry,
    )
    expect(findParts(scene, { type: 'box' }).map((p) => p.id)).toEqual(['b1', 'b2'])
    expect(findParts(scene, { room: 'kitchen' }).map((p) => p.id)).toEqual(['b1'])
    expect(findParts(scene, { name: 'island' }).map((p) => p.id)).toEqual(['b1'])
  })
})

describe('checks', () => {
  const room = (inner: string) =>
    design(`<makeroom-room id="r" name="Living" width="20ft" depth="16ft">${inner}</makeroom-room>
      <makeroom-wall id="w" x1="0" y1="16ft" x2="20ft" y2="16ft"><makeroom-door id="d" offset="2ft" width="3ft" swing="out"></makeroom-door></makeroom-wall>`)

  test('clean room has no problems', () => {
    expect(
      runChecks(buildScene(room(`<makeroom-table id="a" x="5ft" y="4ft"></makeroom-table>`), registry)),
    ).toEqual([])
  })

  test('overlap', () => {
    const p = runChecks(
      buildScene(
        room(
          `<makeroom-table id="a" x="5ft" y="4ft"></makeroom-table><makeroom-table id="b" x="7ft" y="4ft"></makeroom-table>`,
        ),
        registry,
      ),
    )
    expect(p.map((x) => x.kind)).toEqual(['overlap'])
    expect(p[0].message).toBe('Table overlaps Table by 3 ft')
  })

  test('narrow walkway with the gap to draw', () => {
    const p = runChecks(
      buildScene(
        room(
          `<makeroom-table id="a" x="5ft" y="4ft"></makeroom-table><makeroom-table id="b" x="5ft" y="9ft 10in"></makeroom-table>`,
        ),
        registry,
      ),
    )
    expect(p.map((x) => x.kind)).toEqual(['walkway'])
    expect(p[0].message).toBe('2 ft 10 in between Table and Table. Walkways need 3 ft.')
    expect(p[0].at).toBeDefined()
  })

  test('outside the room and into a wall', () => {
    const p = runChecks(
      buildScene(room(`<makeroom-table id="a" x="19ft" y="4ft"></makeroom-table>`), registry),
    )
    expect(p.map((x) => x.kind)).toEqual(['outside'])
    const q = runChecks(
      buildScene(room(`<makeroom-table id="a" x="10ft" y="15ft"></makeroom-table>`), registry),
    )
    expect(q.map((x) => x.kind)).toContain('wall')
  })

  test('blocked door', () => {
    const scene = buildScene(
      design(`<makeroom-wall id="w" x1="0" y1="0" x2="20ft" y2="0"><makeroom-door id="d" offset="2ft" width="3ft"></makeroom-door></makeroom-wall>
        <makeroom-table id="a" x="4ft" y="2ft" width="3ft" depth="2ft"></makeroom-table>`),
      registry,
    )
    expect(runChecks(scene).map((x) => x.kind)).toEqual(['door'])
  })
})

describe('recipe parts', () => {
  test('boxes with formulas, repeats and cuts, centered on x and y', () => {
    const doc = design(`<makeroom-type name="shelf" label="Shelf" walkway="true">
        <makeroom-setting name="width" kind="length" default="3ft"></makeroom-setting>
        <makeroom-setting name="shelves" kind="number" default="3"></makeroom-setting>
        <makeroom-box x="0" y="0" z="0" w="width" d="1ft" h="6ft" material="oak">
          <makeroom-cut x="1in" y="1in" z="1in" w="width - 2in" d="1ft" h="6ft - 2in"></makeroom-cut>
        </makeroom-box>
        <makeroom-box repeat="shelves" x="1in" y="1in" z="(i + 1) * 1ft 6in" w="width - 2in" d="11in" h="1in" material="oak"></makeroom-box>
      </makeroom-type>
      <makeroom-shelf id="s" x="10ft" y="10ft" shelves="2"></makeroom-shelf>`)
    const scene = buildScene(doc, registry)
    expect(scene.errors).toEqual([])
    const s = scene.parts.get('s')!
    expect(s.footprint!.cx).toBeCloseTo(10 * FT)
    expect(s.footprint!.w).toBeCloseTo(3 * FT)
    expect(s.z1).toBeCloseTo(6 * FT)
    const boxes = scene.solids.filter((x) => x.nodeId === 's')
    expect(boxes.length).toBe(5 + 2)
  })

  test('recipe errors point at the part', () => {
    const doc = design(
      `<makeroom-type name="bad"><makeroom-box w="nope"></makeroom-box></makeroom-type><makeroom-bad id="x"></makeroom-bad>`,
    )
    const scene = buildScene(doc, registry)
    expect(scene.errors[0].id).toBe('x')
    expect(scene.errors[0].message).toMatch(/Unknown name "nope"/)
  })
})

test('plan images give a footprint and extent but no solids', () => {
  const scene = buildScene(
    design(
      `<makeroom-image id="img" src="assets/a.png" x="2ft" y="0" width="40ft" depth="30ft"></makeroom-image>`,
    ),
    registry,
  )
  expect(scene.solids).toEqual([])
  expect(scene.images[0]).toMatchObject({ id: 'img', src: 'assets/a.png', opacity: 0.6 })
  expect(scene.parts.get('img')!.footprint!.cx).toBeCloseTo(22 * FT)
  expect(scene.bounds.w).toBeCloseTo(40 * FT)
  expect(runChecks(scene)).toEqual([])
})
