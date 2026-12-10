// Pictures of the design: for Home thumbnails and for agents that want to see their work.

import type { Problem, Scene } from '@makeroom/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as THREE from 'three'
import { fitBox, PlanDrawing } from './PlanView'
import {
  BG,
  CUT_HEIGHT,
  drawLabels,
  FLAT_FOV,
  FOV,
  fitCamera,
  frontWalls,
  geometryFor,
  ISO,
  lookOf,
  M,
  materialFor,
} from './three-parts'
import type { Angle } from './view-api'
import { blockers, doorways, sightline, walkWorld } from './walk'
import { buildWalkWorld, disposeWalkWorld, SKY_LIGHT, WALK_EXPOSURE, WALK_FOV, walkSky } from './walk-world'

export async function canvasToBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, fail) =>
    c.toBlob((b) => (b ? ok(b) : fail(new Error('Could not make a PNG'))), 'image/png'),
  )
}

/** Draw the plan to a canvas, fitted to the design. Works whichever view is on screen. */
export async function planCanvas(
  scene: Scene,
  problems: Problem[],
  width: number,
  height: number,
  opts: { roomNames?: boolean; selected?: string | null; textScale?: number; pad?: number } = {},
): Promise<HTMLCanvasElement> {
  const box = fitBox(scene, width / height, opts.pad)
  const k = (box.w / width) * (opts.textScale ?? 1)
  const inner = renderToStaticMarkup(
    createElement(PlanDrawing, {
      scene,
      k,
      selected: opts.selected ?? null,
      problems,
      roomNames: opts.roomNames ?? true,
    }),
  )
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" font-family="Inter, system-ui, sans-serif"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="#F4F2EC"/>${inner}</svg>`
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(img, 0, 0)
  return canvas
}

const ANGLES: Record<Exclude<Angle, 'current'>, THREE.Vector3> = {
  iso: ISO,
  front: new THREE.Vector3(0, 0.55, 1).normalize(),
  back: new THREE.Vector3(0, 0.55, -1).normalize(),
  left: new THREE.Vector3(-1, 0.55, 0).normalize(),
  right: new THREE.Vector3(1, 0.55, 0).normalize(),
  // A hair to the south, so north is at the top of the picture.
  top: new THREE.Vector3(0, 1, 0.0001).normalize(),
}

let renderer: THREE.WebGLRenderer | null = null

/**
 * Render the design in 3D without the on-screen canvas, so pictures work in any view and in a
 * background tab. Front walls are cut low for the chosen camera, like on screen.
 */
export async function render3d(
  scene: Scene,
  width: number,
  height: number,
  opts: { angle?: Angle; cut?: string; roomNames?: boolean } = {},
): Promise<HTMLCanvasElement> {
  renderer ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.shadowMap.enabled = true
  const angle = opts.angle && opts.angle !== 'current' ? opts.angle : 'iso'
  // Looking straight down, a flat lens keeps walls from flaring; every other angle gets mild depth.
  const cam = new THREE.PerspectiveCamera(angle === 'top' ? FLAT_FOV : FOV, width / height, 0.1, 2000)
  fitCamera(cam, null, scene, { width, height }, ANGLES[angle])
  const center = new THREE.Vector3(
    (scene.bounds.x + scene.bounds.w / 2) * M,
    0,
    (scene.bounds.y + scene.bounds.d / 2) * M,
  )
  const front = frontWalls(scene, cam, center, angle === 'top' ? 'none' : (opts.cut ?? 'front'))
  const world = new THREE.Scene()
  world.background = new THREE.Color(BG)
  world.add(new THREE.HemisphereLight('#ffffff', '#d8d2c4', 1.35))
  const sun = new THREE.DirectionalLight('#ffffff', 1.5)
  sun.position.set(center.x + 12, 22, center.z + 8)
  sun.target.position.copy(center)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const span = Math.max(scene.bounds.w, scene.bounds.d) * M
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span })
  sun.shadow.bias = -0.0004
  world.add(sun, sun.target)
  const fill = new THREE.DirectionalLight('#ffffff', 0.35)
  fill.position.set(center.x - 10, 8, center.z - 6)
  world.add(fill)
  const geos: THREE.BufferGeometry[] = []
  for (const s of scene.solids) {
    const g = geometryFor(s, s.wallId && front.has(s.wallId) ? CUT_HEIGHT : undefined, lookOf(scene, s))
    if (!g) continue
    geos.push(g.geo)
    const mesh = new THREE.Mesh(g.geo, materialFor(s.material))
    mesh.position.copy(g.pos)
    mesh.rotation.set(g.rotX, g.rotY, 0, 'YXZ')
    mesh.castShadow = !s.material.startsWith('glass')
    mesh.receiveShadow = true
    world.add(mesh)
  }
  renderer.render(world, cam)
  for (const g of geos) g.dispose()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(renderer.domElement, 0, 0)
  if (opts.roomNames !== false) drawLabels(ctx, scene, cam, width, height)
  return canvas
}

/**
 * The design from inside, at eye height: what someone standing at a spot and facing a way would see.
 * Walls stand at full height, rooms have ceilings and daylight, and doorways in view are named for the
 * room beyond them.
 */
export async function renderWalk(
  scene: Scene,
  width: number,
  height: number,
  at: { x: number; y: number; yaw: number; eye: number; pitch?: number },
): Promise<HTMLCanvasElement> {
  renderer ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.shadowMap.enabled = true
  const cam = new THREE.PerspectiveCamera(WALK_FOV, width / height, 0.05, 800)
  cam.position.set(at.x * M, at.eye * M, at.y * M)
  cam.rotation.set(at.pitch ?? 0, at.yaw, 0, 'YXZ')
  cam.updateMatrixWorld()
  const world = new THREE.Scene()
  const inside = buildWalkWorld(walkWorld(scene))
  world.add(inside)
  // The same sky as on screen: seen through the windows, and lighting the room.
  const sky = walkSky(renderer)
  world.add(sky.dome)
  world.environment = sky.light
  world.environmentIntensity = SKY_LIGHT
  const exposure = renderer.toneMappingExposure
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = WALK_EXPOSURE
  const geos: THREE.BufferGeometry[] = []
  for (const s of scene.solids) {
    const g = geometryFor(s, undefined, lookOf(scene, s))
    if (!g) continue
    geos.push(g.geo)
    const mesh = new THREE.Mesh(g.geo, materialFor(s.material))
    mesh.position.copy(g.pos)
    mesh.rotation.set(g.rotX, g.rotY, 0, 'YXZ')
    mesh.castShadow = !s.material.startsWith('glass')
    mesh.receiveShadow = true
    world.add(mesh)
  }
  renderer.render(world, cam)
  renderer.toneMappingExposure = exposure
  renderer.toneMapping = THREE.NoToneMapping
  sky.dispose()
  for (const g of geos) g.dispose()
  disposeWalkWorld(inside)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(renderer.domElement, 0, 0)
  // Name each doorway that can be seen from here, as the walk view does on screen.
  const sight = blockers(scene, at.eye - 60, at.eye + 60)
  const scale = Math.max(0.8, Math.min(1.4, width / 1100))
  ctx.font = `600 ${Math.round(13 * scale)}px Inter, system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const d of doorways(scene, at)) {
    if (Math.hypot(d.x - at.x, d.y - at.y) > 9000 || !sightline(sight, at.x, at.y, d.x, d.y)) continue
    const v = new THREE.Vector3(d.x * M, d.z * M, d.y * M).project(cam)
    if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue
    const x = ((v.x + 1) / 2) * width
    const y = ((1 - v.y) / 2) * height
    const w = ctx.measureText(d.name).width + 20 * scale
    const h = 24 * scale
    ctx.fillStyle = 'rgba(35, 40, 43, 0.92)'
    ctx.beginPath()
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 7 * scale)
    ctx.fill()
    ctx.fillStyle = '#FBFAF6'
    ctx.fillText(d.name, x, y + 1)
  }
  return canvas
}
