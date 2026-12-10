import { coreRegistry, type Registry } from '@makeroom/engine'
import { HOMES_MATERIALS, HOMES_TYPES } from './homes.ts'

export { HOMES_MATERIALS, HOMES_TYPES } from './homes.ts'

export const PACKS_VERSION = '0.1.0'

/** Core parts plus every built-in pack. The server and the app use the same one. */
export function fullRegistry(): Registry {
  return coreRegistry()
    .register(...HOMES_TYPES)
    .registerMaterials(...HOMES_MATERIALS)
}
