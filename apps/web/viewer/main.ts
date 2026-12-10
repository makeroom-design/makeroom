// The small viewer inside an exported design: loads the baked 3D, lets people turn and zoom it on
// any device, turns the walls in front of a room see-through from every side, and shows room names.
// Walk puts them inside it, at eye height, with the same light and ceilings as the app.

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ahead, type Blocker, beside, EYE, GLIDE, PACE, standNear, step, TURN } from '../src/editor/walk'
import {
  buildWalkWorld,
  SKY_LIGHT,
  WALK_EXPOSURE,
  WALK_FOV,
  type WalkWorld,
  walkSky,
} from '../src/editor/walk-world'

interface Data {
  name: string
  rooms: { name: string; x: number; z: number; size: string }[]
  /** What walking needs: light and ceilings, what's in the way, where to start, and the rooms on the plan. */
  walk?: {
    world: WalkWorld
    blockers: Blocker[]
    start: { x: number; y: number; yaw: number }
    rooms: { name: string; x: number; y: number; w: number; d: number }[]
  }
}

const data = JSON.parse(document.getElementById('makeroom-data')!.textContent!) as Data
const b64 = document.getElementById('makeroom-glb')!.textContent!.trim()
const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

const stage = document.getElementById('stage')!
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
stage.appendChild(renderer.domElement)

const scene = new THREE.Scene()
const PAPER = new THREE.Color('#F4F2EC')
scene.background = PAPER
/** The even light for looking from outside. Walking swaps it for daylight through the windows. */
const outside = new THREE.Group()
outside.add(new THREE.HemisphereLight('#ffffff', '#d8d2c4', 1.35))
const sun = new THREE.DirectionalLight('#ffffff', 1.5)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
outside.add(sun, sun.target)
const fill = new THREE.DirectionalLight('#ffffff', 0.35)
outside.add(fill)
scene.add(outside)
const inside = data.walk ? buildWalkWorld(data.walk.world) : null
if (inside) {
  inside.visible = false
  scene.add(inside)
}

// A long lens for mild depth in 3D, and one so long it's flat for the top view.
const FOV = 24
const FLAT_FOV = 2.5
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 2000)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.maxPolarAngle = Math.PI / 2 - 0.05
controls.screenSpacePanning = true

/** How long a wall takes to fade, in seconds, and how solid a see-through wall is. As in the app. */
const FADE = 0.18
const CLEAR = 0.2

interface Wall {
  full: THREE.Object3D[]
  low: THREE.Object3D[]
  out: [number, number] | null
  /** Each tall piece's own materials, so this wall can fade without the others. */
  mats: THREE.Material[]
  /** How solid the wall is showing: 1 is solid. Unset until first drawn. */
  level?: number
}
const walls: Wall[] = []
const clock = new THREE.Clock()

/** Give a wall piece its own see-through-ready material and return it. */
function ownMaterials(o: THREE.Object3D): THREE.Material[] {
  const out: THREE.Material[] = []
  o.traverse((c) => {
    const mesh = c as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.userData.glass = (mesh.material as THREE.Material).transparent
    const mat = (mesh.material as THREE.Material).clone()
    mat.userData.base = mat.opacity
    mat.userData.seeThrough = mat.transparent
    // Blending is decided when a material is first drawn, so it's on from the start even while solid.
    mat.transparent = true
    mesh.material = mat
    out.push(mat)
  })
  return out
}
const box = new THREE.Box3()
const center = new THREE.Vector3()
const size = new THREE.Vector3()
let top = false
let walking = false
let sky: ReturnType<typeof walkSky> | null = null
let root: THREE.Object3D | null = null
const M = 1 / 1000
const walker = { x: 0, y: 0, yaw: 0, pitch: 0 }
/** Where a tap on the floor is taking the walker. */
let glide: { x: number; y: number } | null = null
const keys = new Set<string>()

function fit() {
  const w = stage.clientWidth
  const h = stage.clientHeight
  renderer.setSize(w, h)
  const span = Math.max(size.x, size.z) * 1.25 || 10
  // From straight above, a hair to the south, so north stays at the top.
  const dir = top ? new THREE.Vector3(0, 1, 0.0001) : new THREE.Vector3(1, 1.05, 1)
  dir.normalize()
  camera.fov = top ? FLAT_FOV : FOV
  camera.aspect = w / h
  // Far enough back that the whole design fits the narrower side of the window.
  const half = Math.tan(((camera.fov / 2) * Math.PI) / 180) * Math.min(1, camera.aspect)
  const dist = (Math.hypot(span, size.y) * 0.5) / half
  camera.position.copy(center).add(dir.multiplyScalar(dist))
  camera.near = Math.max(0.05, dist / 200)
  camera.far = dist * 4 + 200
  camera.updateProjectionMatrix()
  controls.target.copy(center)
  controls.update()
}

new GLTFLoader().parse(bytes.buffer, '', (gltf) => {
  root = gltf.scene
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) {
      // Glass lets the sun through. Checked before a wall piece is made ready to fade.
      const mat = mesh.material as THREE.Material
      mesh.userData.glass ??= mat.transparent || mat.opacity < 1
      mesh.castShadow = !mesh.userData.glass
      mesh.receiveShadow = true
    }
    if (o.name.startsWith('wall-') && o.userData?.wall) {
      const full = o.children.filter((c) => c.name.startsWith('full'))
      walls.push({
        full,
        low: o.children.filter((c) => c.name.startsWith('low')),
        out: (o.userData?.out as [number, number] | null) ?? null,
        mats: full.flatMap(ownMaterials),
      })
    }
  })
  scene.add(root)
  box.setFromObject(root)
  box.getCenter(center)
  box.getSize(size)
  center.y = 0
  sun.position.set(center.x + size.x, size.y * 4 + 10, center.z + size.z * 0.6)
  sun.target.position.copy(center)
  const s = Math.max(size.x, size.z)
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s })
  fill.position.set(center.x - 10, 8, center.z - 6)
  fit()
})

const labels = document.getElementById('labels')!
for (const r of data.rooms) {
  const el = document.createElement('div')
  el.className = 'lbl'
  el.innerHTML = '<b></b><span></span>'
  el.querySelector('b')!.textContent = r.name
  el.querySelector('span')!.textContent = r.size
  labels.appendChild(el)
}

const v = new THREE.Vector3()
function frame() {
  const delta = clock.getDelta()
  if (walking) walk(Math.min(delta, 0.05))
  else controls.update()
  // Only outside walls on the far side stay solid. The ones in front fade until the room shows through.
  const dx = camera.position.x - controls.target.x
  const dz = camera.position.z - controls.target.z
  const len = Math.hypot(dx, dz) || 1
  const fade = Math.min(1, delta / FADE)
  for (const w of walls) {
    // From inside, every wall is solid and stands at full height.
    const solid = walking || (w.out !== null && (w.out[0] * dx + w.out[1] * dz) / len <= -0.2)
    const want = solid ? 1 : CLEAR
    // A wall drawn for the first time starts where it belongs, so nothing fades as the page opens.
    const was = walking ? 1 : (w.level ?? want)
    const now = was < want ? Math.min(want, was + fade) : Math.max(want, was - fade)
    w.level = now
    for (const m of w.mats) {
      m.opacity = m.userData.base * now
      m.depthWrite = now >= 1 && !m.userData.seeThrough
    }
    // From straight above, walls are cut low so the rooms read as a plan.
    for (const o of w.full) {
      o.visible = !top
      o.traverse((c) => {
        c.castShadow = now > 0.5 && !c.userData.glass
      })
    }
    for (const o of w.low) o.visible = top
  }
  renderer.render(scene, camera)
  const W = stage.clientWidth
  const H = stage.clientHeight
  data.rooms.forEach((r, i) => {
    const el = labels.children[i] as HTMLElement
    v.set(r.x, 0.05, r.z).project(camera)
    el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -50%)`
  })
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
addEventListener('resize', () => (walking ? show('walk') : fit()))

/** One step of walking: turn and move with the keys, or carry on toward a tapped spot. */
function walk(dt: number) {
  const all = data.walk!.blockers
  walker.yaw += ((keys.has('arrowleft') ? 1 : 0) - (keys.has('arrowright') ? 1 : 0)) * TURN * dt
  const forth =
    (keys.has('arrowup') || keys.has('w') ? 1 : 0) - (keys.has('arrowdown') || keys.has('s') ? 1 : 0)
  const side = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0)
  if (forth || side) {
    glide = null
    const [ax, ay] = ahead(walker.yaw)
    const [bx, by] = beside(walker.yaw)
    const far = (PACE * dt) / Math.hypot(forth, side)
    ;[walker.x, walker.y] = step(
      all,
      walker.x,
      walker.y,
      (ax * forth + bx * side) * far,
      (ay * forth + by * side) * far,
    )
  }
  if (glide) {
    const dx = glide.x - walker.x
    const dy = glide.y - walker.y
    const left = Math.hypot(dx, dy)
    if (left < 40) glide = null
    else {
      const far = Math.min(left, Math.min(GLIDE, Math.max(700, left * 3.2)) * dt)
      const [nx, ny] = step(all, walker.x, walker.y, (dx / left) * far, (dy / left) * far)
      if (Math.hypot(nx - walker.x, ny - walker.y) < far * 0.15) glide = null
      walker.x = nx
      walker.y = ny
    }
  }
  camera.position.set(walker.x * M, EYE * M, walker.y * M)
  camera.rotation.set(walker.pitch, walker.yaw, 0, 'YXZ')
  const here = data.walk!.rooms.find(
    (r) => walker.x >= r.x && walker.x <= r.x + r.w && walker.y >= r.y && walker.y <= r.y + r.d,
  )
  const name = here?.name ?? 'Outside the rooms'
  if (where.textContent !== name) where.textContent = name
}

// Drag to look. A press that doesn't move is a tap: on the floor, it walks there.
const LOOK = 0.0042
let press: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null
const el = renderer.domElement
el.addEventListener('pointerdown', (e) => {
  if (!walking || e.button !== 0) return
  press = { x: e.clientX, y: e.clientY, yaw: walker.yaw, pitch: walker.pitch, moved: false }
})
addEventListener('pointermove', (e) => {
  if (!walking || !press) return
  const dx = e.clientX - press.x
  const dy = e.clientY - press.y
  if (!press.moved && Math.hypot(dx, dy) < 5) return
  press.moved = true
  walker.yaw = press.yaw + dx * LOOK
  walker.pitch = Math.max(-1.05, Math.min(1.05, press.pitch + dy * LOOK))
})
addEventListener('pointerup', (e) => {
  const was = press
  press = null
  if (!walking || !was || was.moved || !root) return
  const rect = el.getBoundingClientRect()
  const ray = new THREE.Raycaster()
  ray.setFromCamera(
    new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    ),
    camera,
  )
  const hit = ray.intersectObject(root, true).find((h) => h.object.visible)
  // Only the floor takes you somewhere. A wall or a sofa does not.
  if (hit && hit.point.y < 0.06) glide = { x: hit.point.x / M, y: hit.point.z / M }
})
const MOVE = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'])
addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase()
  if (!walking || e.metaKey || e.ctrlKey || !MOVE.has(key)) return
  e.preventDefault()
  keys.add(key)
})
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
addEventListener('blur', () => keys.clear())

const b3d = document.getElementById('b3d')!
const btop = document.getElementById('btop')!
const bwalk = document.getElementById('bwalk')!
const bnames = document.getElementById('bnames')!
const where = document.getElementById('where')!
const hint = document.getElementById('hint')!
const sub = document.getElementById('sub')!
const turnHelp = sub.textContent
if (!data.walk) bwalk.style.display = 'none'

/** Switch between looking from outside (3D or from above) and walking inside. */
function show(mode: '3d' | 'top' | 'walk') {
  const was = walking
  top = mode === 'top'
  walking = mode === 'walk' && !!data.walk
  b3d.classList.toggle('on', mode === '3d')
  btop.classList.toggle('on', mode === 'top')
  bwalk.classList.toggle('on', walking)
  controls.enabled = !walking
  outside.visible = !walking
  if (inside) inside.visible = walking
  // From inside there is a real sky: through the windows, and as the light the room picks up.
  if (walking && !sky) sky = walkSky(renderer)
  if (sky) {
    if (walking) scene.add(sky.dome)
    else scene.remove(sky.dome)
  }
  scene.background = walking ? null : PAPER
  scene.environment = walking && sky ? sky.light : null
  scene.environmentIntensity = walking ? SKY_LIGHT : 1
  renderer.toneMapping = walking ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping
  renderer.toneMappingExposure = walking ? WALK_EXPOSURE : 1
  document.body.classList.toggle('walking', walking)
  sub.textContent = walking ? '' : turnHelp
  hint.style.display = walking ? '' : 'none'
  where.style.display = walking ? '' : 'none'
  if (walking) {
    if (!was) {
      const s = data.walk!.start
      const [x, y] = standNear(data.walk!.blockers, s.x, s.y)
      Object.assign(walker, { x, y, yaw: s.yaw, pitch: 0 })
      glide = null
    }
    renderer.setSize(stage.clientWidth, stage.clientHeight)
    camera.fov = WALK_FOV
    camera.aspect = stage.clientWidth / stage.clientHeight
    camera.near = 0.05
    camera.far = 800
    camera.updateProjectionMatrix()
  } else fit()
}
b3d.onclick = () => show('3d')
btop.onclick = () => show('top')
bwalk.onclick = () => show('walk')
bnames.onclick = () => {
  const on = labels.style.display !== 'none'
  labels.style.display = on ? 'none' : ''
  bnames.classList.toggle('on', !on)
}
