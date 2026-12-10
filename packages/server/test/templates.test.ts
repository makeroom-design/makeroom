import { buildScene, parseMakeRoom, runChecks } from '@makeroom/engine'
import { fullRegistry } from '@makeroom/packs'
import { expect, test } from 'vitest'
import { TEMPLATES, templateThumb } from '../src/templates.ts'

test('every template builds clean, passes every check and has a picture', () => {
  const registry = fullRegistry()
  expect(TEMPLATES.length).toBe(16)
  for (const t of TEMPLATES) {
    const scene = buildScene(parseMakeRoom(t.markup), registry)
    expect(scene.errors, t.id).toEqual([])
    expect(
      runChecks(scene).map((p) => p.message),
      t.id,
    ).toEqual([])
    if (t.id !== 'blank') expect(templateThumb(t.id), t.id).not.toBeNull()
  }
})

test('each kind of template has at least three to pick from', () => {
  for (const group of ['homes', 'rooms', 'work', 'things'])
    expect(TEMPLATES.filter((t) => t.group === group).length, group).toBeGreaterThanOrEqual(3)
})
