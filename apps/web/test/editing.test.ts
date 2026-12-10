import { buildScene, MM, parseMakeRoom } from '@makeroom/engine'
import { describe, expect, test } from 'vitest'
import { moveAttrs, newPartInput, openingSpot, snapMove, snapWallPoint } from '../src/editor/editing.ts'
import { registry } from '../src/registry.ts'

const FT = MM.ft
const doc = parseMakeRoom(`<makeroom-design units="ft">
  <makeroom-room id="r" name="Bedroom" x="10ft" y="0" width="12ft" depth="12ft">
    <makeroom-bed id="bed" x="6ft" y="5ft" rotate="0"></makeroom-bed>
  </makeroom-room>
  <makeroom-wall id="w" x1="10ft" y1="0" x2="22ft" y2="0" thickness="6in"><makeroom-door id="d" offset="1ft" width="3ft"></makeroom-door></makeroom-wall>
  <makeroom-group id="g" x="40ft" y="0" rotate="90"><makeroom-box id="b" x="0" y="0"></makeroom-box></makeroom-group>
</makeroom-design>`)
const scene = buildScene(doc, registry)

describe('moving parts by hand', () => {
  test('parts in a room move in room space', () => {
    expect(moveAttrs(doc, scene, 'bed', FT, -FT)).toEqual({ x: '7ft', y: '4ft' })
  })
  test('walls move both ends, openings slide along their wall', () => {
    expect(moveAttrs(doc, scene, 'w', 0, 2 * FT)).toEqual({ x1: '10ft', y1: '2ft', x2: '22ft', y2: '2ft' })
    expect(moveAttrs(doc, scene, 'd', 2 * FT, 5 * FT)).toEqual({ offset: '3ft' })
    expect(moveAttrs(doc, scene, 'd', 50 * FT, 0)).toEqual({ offset: '9ft' })
  })
  test('parts inside a turned group move the way the person dragged', () => {
    const a = moveAttrs(doc, scene, 'b', FT, 0)!
    expect(a.x).toBe('0')
    expect(a.y).toBe('-1ft')
  })
  test('a bed dragged near a wall snaps flush to its face', () => {
    const bed = scene.parts.get('bed')!
    const top = bed.footprint!.cy - bed.footprint!.d / 2
    const face = 3 * MM.in
    const [, dy] = snapMove(scene, 'bed', 0, face - top + 40, 20)
    expect(top + dy).toBeCloseTo(face, 3)
  })
})

describe('drawing', () => {
  test('wall points snap to corners, then straight lines, then the grid', () => {
    expect(snapWallPoint(scene, null, [10 * FT + 30, 40], 20)).toEqual({ p: [10 * FT, 0], to: 'corner' })
    const s = snapWallPoint(scene, [0, 30 * FT], [8 * FT, 30 * FT + 200], 20)
    expect(s.to).toBe('straight')
    expect(s.p[1]).toBeCloseTo(30 * FT)
    expect(snapWallPoint(scene, null, [101, 30 * FT], 1, true).p).toEqual([4 * MM.in, 30 * FT])
  })
  test('openings land on the wall under the pointer', () => {
    const spot = openingSpot(scene, [16 * FT, 20], 3 * FT, 10)!
    expect(spot.wallId).toBe('w')
    expect(spot.offset).toBeCloseTo(4.5 * FT)
    expect(openingSpot(scene, [16 * FT, 3 * FT], 3 * FT, 10)).toBeNull()
  })
  test('new parts drop into the room under them', () => {
    expect(newPartInput(scene, 'sofa', [15 * FT, 6 * FT])).toEqual({
      type: 'sofa',
      parent: 'r',
      attrs: { x: '5ft', y: '6ft' },
    })
    expect(newPartInput(scene, 'sofa', [30 * FT, 30 * FT]).parent).toBeNull()
  })
})
