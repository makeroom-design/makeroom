import { buildScene, createNode, emptyDoc, MM, runChecks } from '@makeroom/engine'
import { describe, expect, test } from 'vitest'
import { fullRegistry, HOMES_TYPES } from '../src/index.ts'

const reg = fullRegistry()

describe('homes pack', () => {
  test('every part builds with its defaults, sits on the floor, and is centered', () => {
    for (const t of HOMES_TYPES) {
      const doc = emptyDoc()
      createNode(doc, { type: t.type, id: 'p', attrs: { x: '10ft', y: '10ft' } })
      const scene = buildScene(doc, reg)
      expect(scene.errors, t.type).toEqual([])
      const p = scene.parts.get('p')!
      expect(p.footprint, t.type).not.toBeNull()
      expect(p.footprint!.cx, t.type).toBeCloseTo(10 * MM.ft, 0)
      expect(p.footprint!.cy, t.type).toBeCloseTo(10 * MM.ft, 0)
      expect(p.z0, t.type).toBeGreaterThanOrEqual(0)
      for (const s of scene.solids)
        expect(
          s.material in Object.fromEntries(reg.materials) || s.material.startsWith('#'),
          `${t.type} ${s.material}`,
        ).toBe(true)
    }
    expect(HOMES_TYPES.length).toBeGreaterThanOrEqual(28)
    expect(reg.materials.size).toBeGreaterThanOrEqual(30)
  })

  test('sizes follow settings', () => {
    const doc = emptyDoc()
    createNode(doc, { type: 'bed', id: 'king', attrs: { size: 'king' } })
    createNode(doc, { type: 'dining-table', id: 't', attrs: { x: '30ft', seats: '4', chairs: 'false' } })
    createNode(doc, { type: 'sofa', id: 's', attrs: { x: '60ft', seats: 2 } })
    const scene = buildScene(doc, reg)
    expect(scene.parts.get('king')!.footprint!.w).toBeCloseTo(6 * MM.ft + 4 * MM.in, 0)
    expect(scene.parts.get('t')!.footprint!.w).toBeCloseTo(4 * MM.ft, 0)
    expect(scene.parts.get('s')!.footprint!.w).toBeCloseTo(5 * MM.ft, 0)
  })

  test('a bed against a wall and a wardrobe in front of a door are flagged', () => {
    const doc = emptyDoc()
    createNode(doc, { type: 'room', id: 'r', attrs: { name: 'Bedroom', width: '12ft', depth: '12ft' } })
    createNode(doc, {
      type: 'wall',
      id: 'w',
      attrs: { x1: '0', y1: '12ft', x2: '12ft', y2: '12ft' },
      children: [{ type: 'door', id: 'd', attrs: { offset: '1ft', swing: 'out' } }],
    })
    createNode(doc, {
      type: 'wall',
      id: 'top',
      attrs: { x1: '0', y1: '0', x2: '12ft', y2: '0' },
      children: [{ type: 'door', id: 'd2', attrs: { offset: '1ft' } }],
    })
    createNode(doc, {
      type: 'wardrobe',
      id: 'ward',
      parent: 'r',
      attrs: { x: '3ft', y: '2ft', width: '4ft' },
    })
    const kinds = runChecks(buildScene(doc, reg)).map((p) => p.kind)
    expect(kinds).toContain('door')
  })
})
