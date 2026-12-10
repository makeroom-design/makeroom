// The part you're about to place, shown under the pointer before you drop it.

import {
  buildScene,
  type CreateInput,
  createNode,
  emptyDoc,
  type MakeRoomDoc,
  type Scene,
  type Vec2,
} from '@makeroom/engine'
import { registry } from '../registry'
import { grid, newPartInput } from './editing'
import type { EditorState } from './store'

/** The part type being placed: dragged in from the library, or picked for the Add part tool. */
export function placingType(s: EditorState): string | null {
  return s.dragging ?? (s.tool === 'add' ? s.adding : null)
}

/** Where a part dropped at this point would land: on the same grid the real placement uses. */
export function dropPoint(scene: Scene, p: Vec2): Vec2 {
  const g = grid(scene.units)
  return [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g]
}

let cached: { type: string; types: MakeRoomDoc['types']; scene: Scene | null } | null = null

/** One of the part, built on its own at the origin with default settings. */
export function ghostScene(type: string, doc: MakeRoomDoc): Scene | null {
  if (cached?.type === type && cached.types === doc.types) return cached.scene
  let scene: Scene | null = null
  try {
    const units = doc.root.attrs.units === 'm' ? 'm' : 'ft'
    const alone = emptyDoc(units)
    // The design's own part recipes, so parts an agent defined can be previewed too.
    alone.types = structuredClone(doc.types)
    createNode(alone, newPartInput(buildScene(alone, registry), type, [0, 0]) as unknown as CreateInput)
    scene = buildScene(alone, registry)
    if (!scene.solids.length) scene = null
  } catch {
    scene = null
  }
  cached = { type, types: doc.types, scene }
  return scene
}
