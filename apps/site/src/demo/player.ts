// Plays the hero scene in the app's own 3D drawing. The design is rebuilt by the engine whenever the
// script changes it, and each solid becomes a mesh the same way the editor and its pictures make them.

import {
  buildScene,
  formatLength,
  type Problem,
  parseMakeRoom,
  runChecks,
  type Scene,
} from '@makeroom/engine'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import markup from '../../../../packages/server/templates/2bhk.makeroom?raw'
import {
  BG,
  FOV,
  fitCamera,
  frontWalls,
  geometryFor,
  lookOf,
  M,
  materialFor,
} from '../../../web/src/editor/three-parts'
import { EYE, facing, walkWorld } from '../../../web/src/editor/walk'
import {
  buildWalkWorld,
  SKY_LIGHT,
  WALK_EXPOSURE,
  WALK_FOV,
  walkSky,
} from '../../../web/src/editor/walk-world'
import { registry } from '../../../web/src/registry'
import { type Frame, makeStory, type Point, PROMPT, type Who } from './script'

/** Where the flat is seen from: the south and well above, so the living room is in front and in full view. */
const FROM = new THREE.Vector3(0.3, 1.3, 1).normalize()
/** A little closer than a snug fit, which leaves room for the walls' height that isn't there once they're cut. */
const CLOSER = 1.06
export type View = '3d' | 'plan' | 'walk'

/** In the Walk tab the visitor stands in the living room and the view turns slowly from side to side. */
const SWEEP = 0.3
const SWEEP_EVERY = 16
/** How solid a see-through wall is. As in the editor. */
const CLEAR = 0.2
/** How far above its place a new thing starts, in meters, before it settles. */
const DROP = 0.45

interface Held {
  mesh: THREE.Mesh
  sig: string
  nodeId: string
  y: number
}

/**
 * Start the scene inside `host`. With `still`, it shows one moment (the finished flat, unless `at` names
 * another) and does not move. Throws if
 * the browser can't draw 3D, so the caller can keep the picture that is already there.
 */
export function mount(host: HTMLElement, opts: { still?: boolean; at?: number } = {}) {
  const stage = host.querySelector<HTMLElement>('[data-stage]')!
  const full = parseMakeRoom(markup)
  const whole = buildScene(full, registry)
  const story = makeStory(full, whole)

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: opts.still })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  stage.appendChild(renderer.domElement)

  const world = new THREE.Scene()
  world.background = new THREE.Color(BG)
  const b = whole.bounds
  const middle = new THREE.Vector3((b.x + b.w / 2) * M, 0, (b.y + b.d / 2) * M)
  // The even light the flat has seen from outside. The Walk tab swaps it for daylight through the windows.
  const outside = new THREE.Group()
  outside.add(new THREE.HemisphereLight('#ffffff', '#d8d2c4', 1.35))
  const sun = new THREE.DirectionalLight('#ffffff', 1.5)
  sun.position.set(middle.x + 12, 22, middle.z + 8)
  sun.target.position.copy(middle)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const span = Math.max(b.w, b.d) * M
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span })
  sun.shadow.bias = -0.0004
  outside.add(sun, sun.target)
  const fill = new THREE.DirectionalLight('#ffffff', 0.35)
  fill.position.set(middle.x - 10, 8, middle.z - 6)
  outside.add(fill)
  world.add(outside)

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 2000)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableZoom = false
  controls.enablePan = false
  // On a phone a finger on the picture should scroll the page, not turn the flat.
  if (window.matchMedia('(pointer: coarse)').matches) {
    controls.enabled = false
    renderer.domElement.style.touchAction = 'auto'
  }

  // The Walk tab: where the visitor stands, and the room's own light, made the first time it's opened.
  let view: View = '3d'
  const walkCam = new THREE.PerspectiveCamera(WALK_FOV, 1, 0.05, 800)
  // In the middle of the living room, looking toward the window wall: the sofa is on the left and the TV on
  // the right, and nothing in the scene is ever put where the visitor stands.
  const living = whole.rooms.find((r) => r.id === 'living')!
  const FT = 304.8
  const at = { x: living.x + 7.5 * FT, y: living.y + 10.2 * FT }
  const stand = { ...at, yaw: facing(at.x, at.y, living.x + 6.1 * FT, living.y + 3.8 * FT) }
  let inside: THREE.Group | null = null
  let sky: ReturnType<typeof walkSky> | null = null
  let turned = 0
  const backdrop = world.background
  const enterWalk = () => {
    if (!inside) {
      inside = buildWalkWorld(walkWorld(whole))
      sky = walkSky(renderer)
    }
    world.add(inside, sky!.dome)
    world.background = null
    world.environment = sky!.light
    world.environmentIntensity = SKY_LIGHT
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = WALK_EXPOSURE
    outside.visible = false
  }
  const leaveWalk = () => {
    if (inside) world.remove(inside, sky!.dome)
    world.background = backdrop
    world.environment = null
    world.environmentIntensity = 1
    renderer.toneMapping = THREE.NoToneMapping
    renderer.toneMappingExposure = 1
    outside.visible = true
  }
  const eye = () => (view === 'walk' ? walkCam : camera)

  // The Plan tab's drawing code comes in when the tab is first opened.
  const planEl = host.querySelector<SVGSVGElement>('[data-plan]')!
  let plan: typeof import('./plan') | null = null
  let planStale = true

  // What is on show.
  const held = new Map<string, Held>()
  let scene: Scene = whole
  let problems: Problem[] = []
  let sceneSig = ''
  let settled = -1
  let stale = true
  let width = 0
  let height = 0

  const sync = (frame: Frame) => {
    const front = view === '3d' ? frontWalls(scene, camera, controls.target, 'front') : new Set<string>()
    const seen = new Set<string>()
    const count = new Map<string, number>()
    for (const s of scene.solids) {
      const n = count.get(s.nodeId) ?? 0
      count.set(s.nodeId, n + 1)
      const key = `${s.nodeId}:${n}`
      seen.add(key)
      // A box or a cylinder that only moved keeps its mesh. Anything else that changed is made again.
      const slides = s.kind === 'box' || s.kind === 'cylinder'
      const sig = JSON.stringify(slides ? { ...s, cx: 0, cy: 0 } : s)
      let h = held.get(key)
      if (h && h.sig !== sig) {
        world.remove(h.mesh)
        h.mesh.geometry.dispose()
        h = undefined
      }
      if (!h) {
        const g = geometryFor(s, undefined, lookOf(scene, s))
        if (!g) {
          held.delete(key)
          continue
        }
        const mesh = new THREE.Mesh(g.geo, materialFor(s.material))
        mesh.position.copy(g.pos)
        mesh.rotation.set(g.rotX, g.rotY, 0, 'YXZ')
        mesh.castShadow = !s.material.startsWith('glass')
        mesh.receiveShadow = true
        if (s.wallId) {
          // A wall has its own material, so it can turn see-through without the others following.
          const own = (mesh.material as THREE.MeshStandardMaterial).clone()
          own.userData.base = own.opacity
          own.userData.glass = own.transparent
          own.transparent = true
          mesh.material = own
        }
        world.add(mesh)
        h = { mesh, sig, nodeId: s.nodeId, y: g.pos.y }
        held.set(key, h)
      } else if (slides && 'cx' in s) {
        h.mesh.position.x = s.cx * M
        h.mesh.position.z = s.cy * M
      }
      if (s.wallId) {
        // Walls between the rooms and the eye are see-through, as the app's 3D view has them.
        const clear = front.has(s.wallId)
        const mat = h.mesh.material as THREE.MeshStandardMaterial
        mat.opacity = mat.userData.base * (clear ? CLEAR : 1)
        mat.depthWrite = !clear && !mat.userData.glass
        h.mesh.castShadow = !clear && !mat.userData.glass
      }
      const land = frame.landing.get(s.nodeId)
      const p = land === undefined ? 1 : 1 - (1 - land) ** 3
      h.mesh.position.y = h.y + (1 - p) * DROP
      if (slides) h.mesh.scale.setScalar(0.86 + 0.14 * p)
    }
    for (const [key, h] of held) {
      if (seen.has(key)) continue
      world.remove(h.mesh)
      h.mesh.geometry.dispose()
      held.delete(key)
    }
  }

  // The things drawn over the picture.
  const q = <T extends Element = HTMLElement>(name: string) => host.querySelector<T>(`[data-${name}]`)!
  const cursorEls: Record<Who, HTMLElement> = { you: q('cursor-you'), claude: q('cursor-claude') }
  const sayEls: Record<Who, HTMLElement> = { you: q('say-you'), claude: q('say-claude') }
  const NAMES: Record<Who, string> = { you: 'You', claude: 'Claude' }
  const marks = q('marks')
  const ask = q('ask')
  const askText = q('ask-text')
  const warn = q('warn')
  const warnText = q('warn-text')
  const gap = q<SVGLineElement>('gap')
  const veil = q('veil')
  const labels = q('labels')
  const roomEls = whole.rooms
    .filter((r) => r.label)
    .map((r) => {
      const el = document.createElement('div')
      el.className = 'room-name'
      const name = document.createElement('b')
      name.textContent = r.name
      const size = document.createElement('span')
      size.textContent = `${formatLength(r.w, whole.units)} × ${formatLength(r.d, whole.units)}`
      el.append(name, size)
      labels.appendChild(el)
      return { el, at: { x: r.x + r.w / 2, y: r.y + r.d / 2, z: 50 } }
    })

  const v = new THREE.Vector3()
  /** Where a point of the design is in the picture, and whether it is in front of the eye. */
  const onScreen = (p: Point): [number, number, boolean] => {
    if (view === 'plan') {
      if (!plan) return [0, 0, false]
      const box = plan.planBox(whole, width, height)
      return [((p.x - box.x) / box.w) * width, ((p.y - box.y) / box.h) * height, true]
    }
    v.set(p.x * M, p.z * M, p.y * M).project(eye())
    return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height, v.z < 1]
  }
  const put = (el: HTMLElement, p: Point) => {
    const [x, y, ok] = onScreen(p)
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    el.style.visibility = ok ? '' : 'hidden'
  }
  const text = (el: HTMLElement, value: string) => {
    if (el.textContent !== value) el.textContent = value
  }

  const overlay = (frame: Frame) => {
    for (const who of ['you', 'claude'] as const) {
      const c = frame.cursors[who]
      put(cursorEls[who], c.at)
      text(sayEls[who], c.label ? `${NAMES[who]} · ${c.label}` : NAMES[who])
      cursorEls[who].classList.toggle('busy', c.busy)
      cursorEls[who].classList.toggle('flip', onScreen(c.at)[0] > width * 0.72)
    }
    marks.classList.toggle('on', frame.drawing)
    text(askText, PROMPT.slice(0, frame.typed))
    ask.classList.toggle('typing', frame.typed > 0 && !frame.sent)
    ask.classList.toggle('sent', frame.sent)
    for (const r of roomEls) put(r.el, r.at)
    const p = problems.find((x) => x.at)
    warn.classList.toggle('on', !!p)
    // The plan drawing marks the gap itself.
    gap.style.opacity = p && view !== 'plan' ? '1' : '0'
    if (p?.at) {
      const [x1, y1] = onScreen({ x: p.at.from[0], y: p.at.from[1], z: 0 })
      const [x2, y2] = onScreen({ x: p.at.to[0], y: p.at.to[1], z: 0 })
      gap.setAttribute('x1', x1.toFixed(1))
      gap.setAttribute('y1', y1.toFixed(1))
      gap.setAttribute('x2', x2.toFixed(1))
      gap.setAttribute('y2', y2.toFixed(1))
      const [, , a] = onScreen({ x: p.at.from[0], y: p.at.from[1], z: 0 })
      const [, , c] = onScreen({ x: p.at.to[0], y: p.at.to[1], z: 0 })
      warn.style.visibility = a && c ? '' : 'hidden'
      gap.style.visibility = a && c ? '' : 'hidden'
      warn.style.transform = `translate(${((x1 + x2) / 2).toFixed(1)}px, ${((y1 + y2) / 2).toFixed(1)}px)`
      text(warnText, p.detail ?? p.message)
    }
    veil.style.opacity = opts.still ? '0' : frame.veil.toFixed(3)
  }

  const show = (at: number) => {
    const frame = story.frameAt(at)
    const sig = `${frame.absent.length}|${[...frame.moved].map(([id, s]) => `${id}${s.x.toFixed(3)},${s.y.toFixed(3)}`).join()}`
    if (sig !== sceneSig) {
      sceneSig = sig
      scene = buildScene(story.docAt(frame), registry)
      stale = true
    }
    // The app's own check, run whenever something has come to rest.
    if (frame.settled !== settled) {
      settled = frame.settled
      problems = runChecks(scene)
      planStale = true
    }
    if (view === 'plan') {
      if (plan && (stale || planStale) && width) {
        plan.drawPlan(planEl, whole, scene, problems, width, height)
        planStale = false
        stale = false
      }
    } else if (stale || frame.landing.size || view === 'walk') {
      if (stale || frame.landing.size) sync(frame)
      if (view === 'walk') {
        // Look down the room and turn slowly from side to side, further if the visitor has dragged.
        const sweep = opts.still
          ? 0
          : Math.sin((performance.now() / 1000 / SWEEP_EVERY) * Math.PI * 2) * SWEEP
        walkCam.position.set(stand.x * M, EYE * M, stand.y * M)
        walkCam.rotation.set(-0.13, stand.yaw + sweep + turned, 0, 'YXZ')
        walkCam.updateMatrixWorld()
      }
      renderer.render(world, eye())
      stale = false
    }
    overlay(frame)
  }

  // Start with the finished flat on show, which is what the picture underneath is, then begin again.
  let now = opts.at ?? story.finished
  let last = 0
  let frameId = 0
  let seen = true
  const tick = (ms: number) => {
    frameId = requestAnimationFrame(tick)
    const dt = last ? Math.min((ms - last) / 1000, 0.1) : 0
    last = ms
    now = (now + dt) % story.length
    show(now)
  }
  const run = () => {
    cancelAnimationFrame(frameId)
    last = 0
    if (opts.still) show(now)
    else if (seen && !document.hidden) frameId = requestAnimationFrame(tick)
  }

  const size = () => {
    width = stage.clientWidth
    height = stage.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height)
    const eye = camera.position.clone().sub(controls.target)
    fitCamera(camera, controls, whole, { width, height }, eye.lengthSq() ? eye.normalize() : FROM)
    camera.zoom = CLOSER
    camera.updateProjectionMatrix()
    walkCam.aspect = width / height
    walkCam.updateProjectionMatrix()
    stale = true
    if (opts.still || !frameId) show(now)
  }
  controls.addEventListener('change', () => {
    stale = true
    if (opts.still) show(now)
  })
  new ResizeObserver(size).observe(stage)
  size()
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting
    run()
  }).observe(host)
  document.addEventListener('visibilitychange', run)
  // In the Walk tab, dragging looks left and right.
  let dragFrom: number | null = null
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (view === 'walk' && controls.enabled) dragFrom = e.clientX
  })
  window.addEventListener('pointermove', (e) => {
    if (dragFrom === null) return
    turned += ((e.clientX - dragFrom) / (width || 1)) * 1.4
    dragFrom = e.clientX
    if (opts.still) show(now)
  })
  window.addEventListener('pointerup', () => {
    dragFrom = null
  })

  const setView = async (next: View) => {
    if (next === view) return
    if (next === 'plan' && !plan) plan = await import('./plan')
    if (view === 'walk') leaveWalk()
    view = next
    if (view === 'walk') enterWalk()
    controls.enableRotate = view === '3d'
    host.dataset.view = view
    stale = true
    planStale = true
    show(now)
  }

  show(now)
  run()
  host.classList.add('live')
  return { setView }
}
