// What the walk view adds to a design so it reads from inside: light and ceilings. Built with plain
// three.js so the editor, the pictures agents ask for, and the exported viewer all get the same room.

import * as THREE from 'three'
import { Sky } from 'three/examples/jsm/objects/Sky.js'
import type { Glow, Skirt } from './walk'

const M = 1 / 1000
/** The lens for standing in a room: wide enough to take in the walls either side. */
export const WALK_FOV = 68
const CEILING = '#F3F0EA'
/** How far a ceiling runs past its room, into the walls around it, so no sky shows at the seam. */
const EDGE = 160
/** Skirting boards: how tall and how thick. */
const SKIRT_HIGH = 90
const SKIRT_DEEP = 14
/** Daylight is a touch cool, lamps are warm. */
const DAY = '#F4F8FF'
const LAMP = '#FFD9A8'
/** Where the sun stands: well down from overhead, so it reaches across the floor through a window. */
const SUN = new THREE.Vector3(0.66, 0.52, 0.54).normalize()

export interface WalkWorld {
  bounds: { x: number; y: number; w: number; d: number; h: number }
  ceiling: number
  rooms: { x: number; y: number; w: number; d: number }[]
  windows: Glow[]
  lamps: Glow[]
  skirts?: Skirt[]
}

/**
 * Light and ceilings for the walk view. From outside a design is lit evenly so every room reads; from
 * inside that looks flat. Here the sun comes in only through windows and open doors, each window
 * spills daylight into its room, and lamps glow warm.
 */
export function buildWalkWorld(w: WalkWorld): THREE.Group {
  const group = new THREE.Group()
  group.name = 'makeroom-walk-world'
  const b = w.bounds
  const cx = (b.x + b.w / 2) * M
  const cz = (b.y + b.d / 2) * M
  const top = Math.max(b.h, w.ceiling) * M
  /** Half the size of the box the sun's shadows have to cover. */
  const span = Math.hypot(b.w, b.d) * M * 0.5 + top + 2

  // A little even light, so no corner goes black. Most of the fill comes from the sky (see walkSky),
  // which lights a ceiling less than a floor and so gives the room its depth.
  group.add(new THREE.AmbientLight('#ffffff', 0.22))
  group.add(new THREE.HemisphereLight('#fff1dc', '#a89c8a', 0.62))

  const sun = new THREE.DirectionalLight('#FFF6E6', 3.4)
  sun.position.set(cx + SUN.x * span * 2, SUN.y * span * 2, cz + SUN.z * span * 2)
  sun.target.position.set(cx, 0, cz)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 5
  Object.assign(sun.shadow.camera, {
    left: -span,
    right: span,
    top: span,
    bottom: -span,
    near: 0.5,
    far: span * 4.5,
  })
  group.add(sun, sun.target)

  // The roof: it shows nothing, and keeps the sun out except where there is a window.
  const roof = new THREE.Mesh(
    new THREE.PlaneGeometry(b.w * M + 3, b.d * M + 3),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
  )
  roof.position.set(cx, w.ceiling * M + 0.02, cz)
  roof.rotation.x = Math.PI / 2
  roof.castShadow = true
  roof.name = ROOF
  group.add(roof)

  // Nothing lights a ceiling from below here, so it keeps its own even tone.
  const paint = new THREE.MeshBasicMaterial({ color: CEILING })
  for (const r of w.rooms) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry((r.w + EDGE) * M, (r.d + EDGE) * M), paint)
    mesh.position.set((r.x + r.w / 2) * M, w.ceiling * M, (r.y + r.d / 2) * M)
    mesh.rotation.x = Math.PI / 2
    group.add(mesh)
  }

  // Skirting boards: one mesh for all of them.
  if (w.skirts?.length) {
    const board = new THREE.BoxGeometry(1, SKIRT_HIGH * M, SKIRT_DEEP * M)
    const boards = new THREE.InstancedMesh(
      board,
      new THREE.MeshStandardMaterial({ color: '#F1EEE7', roughness: 0.6 }),
      w.skirts.length,
    )
    const at = new THREE.Object3D()
    w.skirts.forEach((sk, i) => {
      at.position.set(sk.x * M, (SKIRT_HIGH / 2) * M, sk.y * M)
      at.rotation.set(0, -sk.rot, 0)
      at.scale.set(sk.len * M, 1, 1)
      at.updateMatrix()
      boards.setMatrixAt(i, at.matrix)
    })
    boards.receiveShadow = true
    boards.name = 'makeroom-skirting'
    group.add(boards)
  }

  for (const g of w.windows) {
    const light = new THREE.PointLight(DAY, g.power * 7, g.reach * M, 1.6)
    light.position.set(g.x * M, g.z * M, g.y * M)
    group.add(light)
  }
  for (const g of w.lamps) {
    const light = new THREE.PointLight(LAMP, g.power * 3.2, g.reach * M, 1.8)
    light.position.set(g.x * M, g.z * M, g.y * M)
    group.add(light)
  }
  return group
}

/** The name of the unseen roof, so passes that read depth can leave it out. */
export const ROOF = 'makeroom-roof'
/** How bright the walk view is exposed, and how much of the room's light the sky gives. */
export const WALK_EXPOSURE = 0.78
export const SKY_LIGHT = 0.075

/**
 * A real sky for the walk view: a dome to see through the windows, and the same sky as the light
 * surfaces pick up, so a tabletop is brighter than the underside of a shelf and glass has something
 * to reflect. Made once for a renderer; call dispose when the walk ends.
 */
export function walkSky(renderer: THREE.WebGLRenderer): {
  dome: THREE.Mesh
  light: THREE.Texture
  dispose: () => void
} {
  const set = (sky: Sky) => {
    const u = sky.material.uniforms
    u.turbidity.value = 5.5
    u.rayleigh.value = 1.4
    u.mieCoefficient.value = 0.004
    u.mieDirectionalG.value = 0.82
    u.sunPosition.value.copy(SUN)
  }
  const dome = new Sky()
  dome.scale.setScalar(700)
  dome.name = 'makeroom-sky'
  set(dome)
  const lit = new THREE.Scene()
  const inner = new Sky()
  inner.scale.setScalar(1000)
  set(inner)
  lit.add(inner)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const target = pmrem.fromScene(lit, 0, 0.1, 2000)
  pmrem.dispose()
  inner.geometry.dispose()
  inner.material.dispose()
  return {
    dome,
    light: target.texture,
    dispose: () => {
      target.dispose()
      dome.geometry.dispose()
      dome.material.dispose()
    },
  }
}

/** Throw away what buildWalkWorld made. */
export function disposeWalkWorld(group: THREE.Group) {
  group.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) {
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
    const light = o as THREE.DirectionalLight
    if (light.isDirectionalLight) light.shadow.map?.dispose()
  })
}
