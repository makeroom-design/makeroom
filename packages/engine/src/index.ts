export * from './build.ts'
export * from './checks.ts'
export * from './core.ts'
export * from './doc.ts'
export * from './expr.ts'
export * from './geom2d.ts'
export * from './hub.ts'
export * from './markup.ts'
export * from './query.ts'
export * from './types.ts'
export * from './units.ts'

export const ENGINE_VERSION = '0.1.0'

import { CORE_MATERIALS, CORE_TYPES } from './core.ts'
import { Registry } from './types.ts'

/** A registry with only the core parts. Packs add the rest. */
export function coreRegistry(): Registry {
  return new Registry().register(...CORE_TYPES).registerMaterials(...CORE_MATERIALS)
}
