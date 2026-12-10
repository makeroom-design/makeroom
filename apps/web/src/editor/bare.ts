// The design with its furniture taken out, for looking at the rooms on their own.

import type { Scene } from '@makeroom/engine'

/**
 * A copy of the scene without furniture and decor. Walls, doors, windows and fixed things like
 * counters and toilets stay. Nothing in the design changes; this is only what the views draw.
 */
export function withoutFurniture(scene: Scene): Scene {
  const gone = new Set<string>()
  for (const p of scene.parts.values())
    if (p.category === 'furniture' || p.category === 'decor') gone.add(p.id)
  // What sits inside a hidden part goes with it, and a group left with nothing in it goes too.
  for (let more = true; more; ) {
    more = false
    for (const p of scene.parts.values()) {
      if (gone.has(p.id)) continue
      const inside = p.parentId !== null && gone.has(p.parentId)
      const emptied =
        p.category === 'group' &&
        ![...scene.parts.values()].some((c) => c.parentId === p.id && !gone.has(c.id))
      if (inside || emptied) {
        gone.add(p.id)
        more = true
      }
    }
  }
  if (!gone.size) return scene
  return {
    ...scene,
    solids: scene.solids.filter((s) => !gone.has(s.nodeId)),
    parts: new Map([...scene.parts].filter(([id]) => !gone.has(id))),
    order: scene.order.filter((id) => !gone.has(id)),
  }
}
