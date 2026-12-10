import { buildScene, parseMakeRoom } from '@makeroom/engine'
import { expect, test } from 'vitest'
import { withoutFurniture } from '../src/editor/bare'
import {
  blockers,
  clear,
  compass,
  doorways,
  lampGlows,
  screens,
  shotSpot,
  sightline,
  startSpot,
  step,
  windowGlows,
} from '../src/editor/walk'
import { registry } from '../src/registry'

// Two rooms side by side, 4 m square each, with a door in the wall between them and a wardrobe in the first.
const scene = buildScene(
  parseMakeRoom(`<makeroom-design units="m" ceiling="3m">
  <makeroom-room id="a" name="Hall" x="0" y="0" width="4m" depth="4m">
    <makeroom-wardrobe id="t" x="2m" y="1m"></makeroom-wardrobe>
  </makeroom-room>
  <makeroom-room id="b" name="Study" x="4m" y="0" width="4m" depth="4m"></makeroom-room>
  <makeroom-wall id="top" x1="0" y1="0" x2="8m" y2="0"></makeroom-wall>
  <makeroom-wall id="bottom" x1="8m" y1="4m" x2="0" y2="4m"></makeroom-wall>
  <makeroom-wall id="left" x1="0" y1="4m" x2="0" y2="0"></makeroom-wall>
  <makeroom-wall id="right" x1="8m" y1="0" x2="8m" y2="4m"></makeroom-wall>
  <makeroom-wall id="mid" x1="4m" y1="0" x2="4m" y2="4m">
    <makeroom-door id="door" offset="2.5m" width="0.9m"></makeroom-door>
  </makeroom-wall>
</makeroom-design>`),
  registry,
)
const all = blockers(scene)

test('a walker is stopped by a wall but passes through its doorway', () => {
  // Straight at the wall between the rooms, well away from the door.
  const [x] = step(all, 3000, 1000, 2000, 0)
  expect(x).toBeLessThan(4000)
  // Through the doorway, open door and all.
  const [dx, dy] = step(all, 3000, 2950, 2000, 0)
  expect(dx).toBeGreaterThan(4500)
  expect(dy).toBeCloseTo(2950, 0)
})

test('furniture is in the way, and a walker slides along a wall', () => {
  expect(clear(all, 2000, 1000)).toBe(false)
  expect(clear(all, 1000, 3000)).toBe(true)
  // Walking into the top wall at an angle: no closer to it, but still moving along it.
  const [x, y] = step(all, 1000, 400, 600, -600)
  expect(y).toBeGreaterThan(200)
  expect(x).toBeGreaterThan(1300)
})

test('a walk starts on clear floor in the room that is selected', () => {
  const at = startSpot(scene, 'b')
  expect(at.x).toBeGreaterThan(4000)
  expect(clear(all, at.x, at.y)).toBe(true)
  // With nothing selected it's the biggest room; these two tie, so either will do.
  expect(clear(all, startSpot(scene, null).x, startSpot(scene, null).y)).toBe(true)
})

test('a doorway is named for the room on its far side, and walls hide what is behind them', () => {
  expect(doorways(scene, { x: 1000, y: 3000 }).map((d) => d.name)).toEqual(['Study'])
  expect(doorways(scene, { x: 6000, y: 3000 }).map((d) => d.name)).toEqual(['Hall'])
  const high = screens(scene)
  expect(sightline(high, 1000, 3000, 4000, 2950)).toBe(true)
  expect(sightline(high, 1000, 1000, 7000, 1000)).toBe(false)
})

test('daylight comes in at outside windows, and lamps glow where their shades are', () => {
  const lit = buildScene(
    parseMakeRoom(`<makeroom-design units="m" ceiling="3m">
  <makeroom-room id="a" name="Hall" x="0" y="0" width="4m" depth="4m">
    <makeroom-lamp id="lamp" x="1m" y="3m"></makeroom-lamp>
  </makeroom-room>
  <makeroom-room id="b" name="Study" x="4m" y="0" width="4m" depth="4m"></makeroom-room>
  <makeroom-wall id="top" x1="0" y1="0" x2="8m" y2="0">
    <makeroom-window id="out" offset="1m" width="1.5m"></makeroom-window>
  </makeroom-wall>
  <makeroom-wall id="mid" x1="4m" y1="0" x2="4m" y2="4m">
    <makeroom-window id="between" offset="1m" width="1m"></makeroom-window>
  </makeroom-wall>
</makeroom-design>`),
    registry,
  )
  // The window between two rooms lets in no daylight. The outside one does, from just inside the hall.
  const windows = windowGlows(lit)
  expect(windows.map((g) => g.id)).toEqual(['out'])
  expect(windows[0].x).toBeCloseTo(1750, 0)
  expect(windows[0].y).toBeGreaterThan(0)
  expect(windows[0].y).toBeLessThan(400)
  const lamps = lampGlows(lit)
  expect(lamps.map((g) => g.id)).toEqual(['lamp'])
  expect(lamps[0].z).toBeGreaterThan(1000)
})

test('a picture from inside stands where it is asked to and faces what it is asked to', () => {
  // With nothing asked, it's the first big room.
  expect(shotSpot(scene, {}).room).toBe('Hall')
  // A room by name, facing a compass direction.
  const study = shotSpot(scene, { room: 'study', toward: 'south' })
  expect(study.room).toBe('Study')
  expect(compass(study.yaw)).toBe('south')
  // A point to stand at, facing a part: the wardrobe is up the plan and to the right of it.
  const at = shotSpot(scene, { x: 1000, y: 3000, toward: 't' })
  expect([at.x, at.y]).toEqual([1000, 3000])
  expect(compass(at.yaw)).toBe('north-east')
  // Only a thing to look at: stand a few steps back from it, facing it.
  const back = shotSpot(scene, { toward: 't' })
  expect(clear(all, back.x, back.y)).toBe(true)
  expect(Math.hypot(back.x - 2000, back.y - 1000)).toBeLessThan(2600)
  expect(compass(back.yaw)).toBe(compass(Math.atan2(-(2000 - back.x), -(1000 - back.y))))
  // Asking for what isn't there says what is.
  expect(() => shotSpot(scene, { room: 'Pantry' })).toThrow(/The rooms are: Hall, Study/)
  expect(() => shotSpot(scene, { toward: 'nowhere' })).toThrow(/north, east, south, west/)
})

test('with furniture off, the rooms stay and a walker passes where the wardrobe stood', () => {
  const bare = withoutFurniture(scene)
  expect(bare.parts.has('t')).toBe(false)
  expect(bare.solids.some((s) => s.nodeId === 't')).toBe(false)
  expect(bare.rooms.length).toBe(2)
  expect(bare.parts.has('door')).toBe(true)
  expect(clear(blockers(bare), 2000, 1000)).toBe(true)
  // The design itself is untouched.
  expect(scene.parts.has('t')).toBe(true)
})
