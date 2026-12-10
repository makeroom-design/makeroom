// Turns engine solids into three.js meshes. Plan (x, y) in mm maps to three (X, Z) in meters, height to Y.

import { formatLength, type Material as PartMaterial, type Scene, type WorldSolid } from '@makeroom/engine'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { registry } from '../registry'

export const M = 1 / 1000
export const BG = '#F4F2EC'
export const CUT_HEIGHT = 1100
export const ISO = new THREE.Vector3(1, 1.05, 1).normalize()

// drei's controls type lives in three-stdlib, which isn't a direct dependency.
type Controls = any

const matCache = new Map<string, THREE.MeshStandardMaterial>()

type Finish = NonNullable<PartMaterial['finish']>

/** A small random source that gives the same surface every time, so a design looks the same twice. */
function dice(seed: number) {
  let n = seed
  return () => {
    n = (n * 16807) % 2147483647
    return (n - 1) / 2147483646
  }
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, by: number, rnd: () => number) {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * by
    d[i] += n
    d[i + 1] += n
    d[i + 2] += n
  }
  ctx.putImageData(img, 0, 0)
}

/**
 * What each finish looks like close up, drawn once: the grain of wood, the weave of cloth, the joints
 * between tiles, the flecks in stone. They are pale and neutral, so the material's own color shows
 * through them. How big one repeat is in the room, across and along, is in SURFACE below.
 */
const SURFACE: Partial<
  Record<
    Finish,
    { size: [number, number]; draw: (c: CanvasRenderingContext2D, w: number, h: number) => void }
  >
> = {
  wood: {
    // Narrow across the grain, long along it.
    size: [0.45, 1.8],
    draw: (c, w, h) => {
      const rnd = dice(7)
      c.fillStyle = '#f1eeea'
      c.fillRect(0, 0, w, h)
      for (let k = 0; k < 80; k++) {
        const x = rnd() * w
        const sway = 1 + rnd() * 4
        const f = 0.004 + rnd() * 0.01
        c.strokeStyle = '#5b4a3a'
        c.globalAlpha = 0.05 + rnd() * 0.16
        c.lineWidth = 0.6 + rnd() * 2.2
        c.beginPath()
        for (let y = 0; y <= h; y += 8) {
          const xx = x + Math.sin(y * f + k) * sway
          if (y) c.lineTo(xx, y)
          else c.moveTo(xx, y)
        }
        c.stroke()
      }
      c.globalAlpha = 1
      speckle(c, w, h, 9, rnd)
    },
  },
  fabric: {
    size: [0.32, 0.32],
    draw: (c, w, h) => {
      const rnd = dice(11)
      c.fillStyle = '#efefef'
      c.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 2) {
        c.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.06})`
        c.fillRect(0, y, w, 1)
      }
      for (let x = 0; x < w; x += 2) {
        c.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.07})`
        c.fillRect(x, 0, 1, h)
      }
      speckle(c, w, h, 14, rnd)
    },
  },
  tile: {
    // Two tiles each way, 2 ft square each.
    size: [1.22, 1.22],
    draw: (c, w, h) => {
      const rnd = dice(23)
      c.fillStyle = '#f3f1ee'
      c.fillRect(0, 0, w, h)
      for (let k = 0; k < 18; k++) {
        const x = rnd() * w
        const y = rnd() * h
        const r = 30 + rnd() * w * 0.3
        const g = c.createRadialGradient(x, y, 0, x, y, r)
        g.addColorStop(0, `rgba(190,184,176,${rnd() * 0.22})`)
        g.addColorStop(1, 'rgba(190,184,176,0)')
        c.fillStyle = g
        c.fillRect(0, 0, w, h)
      }
      speckle(c, w, h, 5, rnd)
      // The joints.
      c.strokeStyle = 'rgba(96,92,86,0.55)'
      c.lineWidth = 3
      for (let i = 0; i <= 2; i++) {
        c.beginPath()
        c.moveTo((i * w) / 2, 0)
        c.lineTo((i * w) / 2, h)
        c.stroke()
        c.beginPath()
        c.moveTo(0, (i * h) / 2)
        c.lineTo(w, (i * h) / 2)
        c.stroke()
      }
    },
  },
  stone: {
    size: [1.5, 1.5],
    draw: (c, w, h) => {
      const rnd = dice(41)
      c.fillStyle = '#eeeceb'
      c.fillRect(0, 0, w, h)
      for (let k = 0; k < 2600; k++) {
        const v = rnd()
        c.fillStyle =
          v < 0.6 ? 'rgba(70,66,62,0.16)' : v < 0.9 ? 'rgba(255,255,255,0.4)' : 'rgba(40,36,34,0.25)'
        c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2.5, 1 + rnd() * 2.5)
      }
      // A few soft veins.
      c.filter = 'blur(1.2px)'
      for (let k = 0; k < 5; k++) {
        let x = rnd() * w
        let y = rnd() * h
        let a = rnd() * Math.PI * 2
        c.strokeStyle = 'rgba(120,114,108,0.22)'
        c.lineWidth = 0.8 + rnd() * 1.6
        c.beginPath()
        c.moveTo(x, y)
        for (let n = 0; n < 60; n++) {
          a += (rnd() - 0.5) * 0.6
          x += Math.cos(a) * 9
          y += Math.sin(a) * 9
          c.lineTo(x, y)
        }
        c.stroke()
      }
      c.filter = 'none'
    },
  },
}

const surfaceCache = new Map<Finish, THREE.Texture | null>()
function surfaceFor(finish: Finish): THREE.Texture | null {
  if (surfaceCache.has(finish)) return surfaceCache.get(finish) ?? null
  const spec = SURFACE[finish]
  let tex: THREE.Texture | null = null
  // Only where there is a page to draw on. Tests and the core have no canvas.
  if (spec && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = finish === 'wood' ? 1024 : 512
    const ctx = canvas.getContext('2d')
    if (ctx) {
      spec.draw(ctx, canvas.width, canvas.height)
      tex = new THREE.CanvasTexture(canvas)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.anisotropy = 8
    }
  }
  surfaceCache.set(finish, tex)
  return tex
}

function finishOf(name: string): Finish {
  return registry.materials.get(name)?.finish ?? 'paint'
}

export function colorOf(name: string): string {
  if (/^#[0-9a-f]{3,8}$/i.test(name)) return name
  return registry.materials.get(name)?.color ?? '#C8C3B8'
}

export function materialFor(name: string): THREE.MeshStandardMaterial {
  let m = matCache.get(name)
  if (m) return m
  const def: PartMaterial | undefined = registry.materials.get(name)
  const color = colorOf(name)
  const finish = def?.finish ?? 'paint'
  m = new THREE.MeshStandardMaterial({
    color,
    map: surfaceFor(finish),
    roughness:
      def?.roughness ??
      (finish === 'glass'
        ? 0.1
        : finish === 'metal'
          ? 0.4
          : finish === 'tile' || finish === 'stone'
            ? 0.38
            : finish === 'wood'
              ? 0.6
              : finish === 'fabric'
                ? 0.95
                : 0.88),
    metalness: def?.metalness ?? 0,
    transparent: (def?.opacity ?? 1) < 1,
    opacity: def?.opacity ?? 1,
    depthWrite: (def?.opacity ?? 1) >= 1,
  })
  matCache.set(name, m)
  return m
}

/** How a solid should look beyond its plain shape: softened edges, and a surface laid at real size. */
export interface Look {
  /** Radius to round a box's edges by, in mm. 0 keeps them sharp. */
  round: number
  /** How big one repeat of the surface is, in meters: across, and along the grain. */
  size?: [number, number]
}

/**
 * Furniture has softened edges, more so where it is upholstered; walls, floors and fixtures stay crisp.
 * Anything with a grain, a weave or joints gets its surface at real size.
 */
export function lookOf(scene: Scene, s: WorldSolid): Look {
  const finish = finishOf(s.material)
  const kind = scene.parts.get(s.nodeId)?.category
  const soft = (kind === 'furniture' || kind === 'decor') && finish !== 'glass'
  return { round: soft ? (finish === 'fabric' ? 38 : 9) : 0, size: SURFACE[finish]?.size }
}

/**
 * Lay a surface over a shape at real size, whatever the shape: each face is mapped flat, along the two
 * directions it lies in. On a flat top the grain runs the long way; on an upright face it runs up.
 */
function laySurface(geo: THREE.BufferGeometry, [across, along]: [number, number], up: 0 | 1 | 2) {
  const p = geo.attributes.position
  const n = geo.attributes.normal
  const uv = geo.attributes.uv
  if (!p || !n || !uv) return
  geo.computeBoundingBox()
  const size = geo.boundingBox!.getSize(new THREE.Vector3()).toArray()
  const at = [0, 0, 0]
  const nn = [0, 0, 0]
  for (let i = 0; i < p.count; i++) {
    at[0] = p.getX(i)
    at[1] = p.getY(i)
    at[2] = p.getZ(i)
    nn[0] = Math.abs(n.getX(i))
    nn[1] = Math.abs(n.getY(i))
    nn[2] = Math.abs(n.getZ(i))
    const facing = nn[0] > nn[1] && nn[0] > nn[2] ? 0 : nn[1] > nn[2] ? 1 : 2
    const [a, b] = [0, 1, 2].filter((k) => k !== facing)
    // The direction the grain runs: up an upright face, the long way across a flat one.
    const v = facing === up ? (size[a] >= size[b] ? a : b) : a === up ? a : b === up ? b : a
    const u = v === a ? b : a
    uv.setXY(i, at[u] / across, at[v] / along)
  }
  uv.needsUpdate = true
}

export function geometryFor(
  s: WorldSolid,
  clipTop?: number,
  look?: Look,
): { geo: THREE.BufferGeometry; pos: THREE.Vector3; rotY: number; rotX: number } | null {
  let z = s.z
  let h = s.h
  if (clipTop !== undefined) {
    if (z >= clipTop) return null
    h = Math.min(h, clipTop - z)
  }
  if (h <= 0) return null
  if (s.kind === 'box') {
    const w = Math.max(s.w, 1)
    const d = Math.max(s.d, 1)
    // Never rounder than the thinnest side allows, and not at all on something thin as a rug.
    const round = Math.min(look?.round ?? 0, Math.min(w, d, h) / 2 - 2)
    const geo =
      round >= 4
        ? new RoundedBoxGeometry(w * M, h * M, d * M, 2, round * M)
        : new THREE.BoxGeometry(w * M, h * M, d * M)
    if (look?.size) laySurface(geo, look.size, 1)
    return {
      geo,
      pos: new THREE.Vector3(s.cx * M, (z + h / 2) * M, s.cy * M),
      rotY: -s.rot,
      rotX: 0,
    }
  }
  if (s.kind === 'cylinder') {
    const geo = new THREE.CylinderGeometry(s.r * M, s.r * M, h * M, 32)
    // Only the flat ends: a surface wrapped round the side would show a seam.
    if (look?.size && s.r > h) laySurface(geo, look.size, 1)
    return {
      geo,
      pos: new THREE.Vector3(s.cx * M, (z + h / 2) * M, s.cy * M),
      rotY: 0,
      rotX: 0,
    }
  }
  const shape = new THREE.Shape(s.points.map(([x, y]) => new THREE.Vector2(x * M, -y * M)))
  z = s.z
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h * M, bevelEnabled: false })
  if (look?.size) laySurface(geo, look.size, 2)
  return {
    geo,
    pos: new THREE.Vector3(0, z * M, 0),
    rotY: 0,
    rotX: -Math.PI / 2,
  }
}

/** Which walls face the camera and should be shown cut low. */
export function frontWalls(
  scene: Scene,
  camera: THREE.Camera,
  target: THREE.Vector3,
  mode: string,
): Set<string> {
  const front = new Set<string>()
  if (mode === 'none') return front
  if (mode === 'all') {
    for (const w of scene.walls) front.add(w.id)
    return front
  }
  const dir = new THREE.Vector2(camera.position.x - target.x, camera.position.z - target.z).normalize()
  const inRoom = (x: number, y: number) =>
    scene.rooms.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d)
  const cx = scene.bounds.x + scene.bounds.w / 2
  const cy = scene.bounds.y + scene.bounds.d / 2
  for (const w of scene.walls) {
    const mx = (w.x1 + w.x2) / 2
    const my = (w.y1 + w.y2) / 2
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1
    const nx = -(w.y2 - w.y1) / len
    const ny = (w.x2 - w.x1) / len
    if (scene.rooms.length) {
      // Dollhouse view: only outside walls on the far side stay tall.
      const reach = w.thickness / 2 + 600
      const outA = !inRoom(mx + nx * reach, my + ny * reach)
      const outB = !inRoom(mx - nx * reach, my - ny * reach)
      if (outA === outB) {
        front.add(w.id)
        continue
      }
      const ox = outA ? nx : -nx
      const oy = outA ? ny : -ny
      if (ox * dir.x + oy * dir.y > -0.2) front.add(w.id)
      continue
    }
    const facing = Math.abs(nx * dir.x + ny * dir.y)
    const side = ((mx - cx) * dir.x + (my - cy) * dir.y) * M
    if (facing > 0.25 && side > -0.15) front.add(w.id)
  }
  return front
}

/** The 3D lens: a long one, so rooms get a little depth without the far side shrinking much. */
export const FOV = 24
/** A lens so long it's flat. Used looking straight down, where depth only smears the walls. */
export const FLAT_FOV = 2.5

/** Millimeters of design that one screen pixel covers at the point the camera looks at. */
export function mmPerPixel(camera: THREE.Camera, target: THREE.Vector3, heightPx: number): number {
  const cam = camera as THREE.PerspectiveCamera
  const dist = cam.position.distanceTo(target)
  return ((2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / (heightPx || 1)) * 1000
}

/** Place the camera along `dir` so the whole design fits the view, with a small margin. */
export function fitCamera(
  camera: THREE.PerspectiveCamera,
  controls: Controls | null,
  scene: Scene,
  size: { width: number; height: number },
  dir = ISO,
) {
  const b = scene.bounds
  const w = Math.max(b.w, 3000)
  const d = Math.max(b.d, 3000)
  const center = new THREE.Vector3((b.x + b.w / 2) * M, 0, (b.y + b.d / 2) * M)
  // Aim first from an arbitrary distance, to learn where each corner sits in the view.
  const far = Math.max(w, d) * M * 3 + 20
  camera.position.copy(center.clone().add(dir.clone().multiplyScalar(far)))
  camera.up.set(0, 1, 0)
  camera.lookAt(center)
  camera.updateMatrixWorld()
  const inv = camera.matrixWorldInverse
  const corners: THREE.Vector3[] = []
  for (const x of [center.x * 1000 - w / 2, center.x * 1000 + w / 2])
    for (const z of [center.z * 1000 - d / 2, center.z * 1000 + d / 2])
      for (const y of [0, Math.max(b.h, 1)])
        corners.push(new THREE.Vector3(x * M, y * M, z * M).applyMatrix4(inv))
  const xs = corners.map((v) => v.x)
  const ys = corners.map((v) => v.y)
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  // How far back the camera must sit for every corner to land inside the view.
  const aspect = size.width / (size.height || 1)
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const tanH = tanV * aspect
  const pad = 1.12
  let dist = 0.5
  for (const v of corners) {
    const deeper = -v.z - far
    dist = Math.max(
      dist,
      (pad * Math.abs(v.x - cx)) / tanH - deeper,
      (pad * Math.abs(v.y - cy)) / tanV - deeper,
    )
  }
  // Center the view on the design, not on its floor.
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
  center.add(right.multiplyScalar(cx)).add(up.multiplyScalar(cy))
  camera.position.copy(center.clone().add(dir.clone().multiplyScalar(dist)))
  camera.aspect = aspect
  camera.zoom = 1
  camera.near = Math.max(0.05, dist / 200)
  camera.far = dist * 4 + 200
  camera.updateProjectionMatrix()
  camera.lookAt(center)
  if (controls) {
    controls.target.copy(center)
    controls.update()
  }
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  cam: THREE.Camera,
  width: number,
  height: number,
) {
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  for (const r of scene.rooms.filter((r) => r.label)) {
    const v = new THREE.Vector3((r.x + r.w / 2) * M, 0.05, (r.y + r.d / 2) * M).project(cam)
    const x = ((v.x + 1) / 2) * width
    const y = ((1 - v.y) / 2) * height
    const scale = Math.max(0.7, Math.min(1.2, width / 1100))
    ctx.font = `600 ${Math.round(13 * scale)}px Inter, system-ui, sans-serif`
    ctx.strokeStyle = BG
    ctx.lineWidth = 4
    ctx.strokeText(r.name, x, y)
    ctx.fillStyle = '#23282B'
    ctx.fillText(r.name, x, y)
    ctx.font = `${Math.round(11.5 * scale)}px Inter, system-ui, sans-serif`
    const sub = `${formatLength(r.w, scene.units)} × ${formatLength(r.d, scene.units)}`
    ctx.strokeText(sub, x, y + 15 * scale)
    ctx.fillStyle = '#3F474A'
    ctx.fillText(sub, x, y + 15 * scale)
  }
}
