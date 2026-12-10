import type { Scene } from '@makeroom/engine'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { EditorStore } from './store'
import { M } from './three-parts'
import { viewApi } from './view-api'
import {
  ahead,
  beside,
  blockers,
  GLIDE,
  PACE,
  standNear,
  startSpot,
  step,
  TURN,
  viewSpot,
  walkApi,
  walker,
} from './walk'
import { WALK_FOV } from './walk-world'

/** How far a drag turns the head, in radians a pixel. */
const LOOK = 0.0042
const MAX_PITCH = 1.05

const MOVE_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'])
/** Keys that walk or turn while the walk view is on screen. The editor leaves these alone then. */
export const isWalkKey = (key: string) => MOVE_KEYS.has(key.toLowerCase())

/**
 * The walk view: the camera sits at the walker's eyes. Drag to look, click the floor to walk there, use
 * the arrow keys to step. Walls and furniture stop you; doorways let you through. Light and ceilings come from
 * WalkLight.
 */
export function WalkRig({
  store,
  scene,
  pick,
}: {
  store: EditorStore
  scene: Scene
  /** What a click on a part selects: the part or the group it's in. */
  pick: (id: string) => string
}) {
  const { camera, gl, scene: three } = useThree()
  const controls = useThree((s) => s.controls) as any
  const all = useMemo(() => blockers(scene), [scene])
  const live = useRef({ scene, all, pick })
  live.current = { scene, all, pick }
  /** Where a click on the floor is taking the walker. */
  const glide = useRef<{ x: number; y: number } | null>(null)
  const keys = useRef(new Set<string>())

  // Stepping in: stand in a room and swap the long lens for a wide one. Stepping out puts the view from
  // outside back exactly as it was.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the walk view opens
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const before = {
      fov: cam.fov,
      near: cam.near,
      far: cam.far,
      position: cam.position.clone(),
      target: controls?.target.clone() as THREE.Vector3 | undefined,
    }
    Object.assign(walker, startSpot(scene, store.state.selected), { pitch: 0 })
    if (controls) controls.enabled = false
    cam.fov = WALK_FOV
    cam.near = 0.05
    cam.far = 800
    cam.updateProjectionMatrix()
    return () => {
      cam.fov = before.fov
      cam.near = before.near
      cam.far = before.far
      cam.position.copy(before.position)
      cam.updateProjectionMatrix()
      if (controls) {
        controls.enabled = true
        if (before.target) controls.target.copy(before.target)
        controls.update()
      }
    }
  }, [])

  useEffect(() => {
    const el = gl.domElement
    const ndcOf = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect()
      return new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      )
    }
    const floorUnder = (ray: THREE.Raycaster): [number, number] | null => {
      const hit = new THREE.Vector3()
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null
      return [hit.x / M, hit.z / M]
    }
    const click = (clientX: number, clientY: number) => {
      const { scene, pick } = live.current
      const ray = new THREE.Raycaster()
      ray.setFromCamera(ndcOf(clientX, clientY), camera)
      const group = three.getObjectByName('makeroom-meshes')
      const hit = group ? ray.intersectObject(group, true).find((h) => h.object.visible) : undefined
      if (!hit) {
        const at = floorUnder(ray)
        if (at) glide.current = { x: at[0], y: at[1] }
        return
      }
      const id = (hit.object.userData as { solid?: { nodeId: string } }).solid?.nodeId
      const part = id ? scene.parts.get(id) : undefined
      // The floor takes you there. Furniture gets selected. A wall does neither.
      if (hit.point.y < 0.06 || part?.category === 'room')
        glide.current = { x: hit.point.x / M, y: hit.point.z / M }
      else if (id && part && part.category !== 'structure') store.select(pick(id))
    }

    let press: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      press = { x: e.clientX, y: e.clientY, yaw: walker.yaw, pitch: walker.pitch, moved: false }
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!press) return
      const dx = e.clientX - press.x
      const dy = e.clientY - press.y
      if (!press.moved && Math.hypot(dx, dy) < 4) return
      press.moved = true
      // The room follows the hand: drag right and it slides right, so you look left.
      walker.yaw = press.yaw + dx * LOOK
      walker.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, press.pitch + dy * LOOK))
    }
    const up = (e: PointerEvent) => {
      const was = press
      press = null
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      if (was && !was.moved) click(e.clientX, e.clientY)
    }
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      return ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName) || t.isContentEditable
    }
    const keyDown = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || !isWalkKey(e.key)) return
      e.preventDefault()
      keys.current.add(e.key.toLowerCase())
    }
    const keyUp = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase())
    const rest = () => keys.current.clear()

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', rest)

    walkApi.jump = (x, y, yaw) => {
      const [sx, sy] = standNear(live.current.all, x, y)
      walker.x = sx
      walker.y = sy
      if (yaw !== undefined) walker.yaw = yaw
      glide.current = null
    }
    walkApi.walkTo = (x, y) => {
      glide.current = { x, y }
    }
    walkApi.screen = (x, y, z) => {
      const v = new THREE.Vector3(x * M, z * M, y * M).project(camera)
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null
      return [((v.x + 1) / 2) * el.clientWidth, ((1 - v.y) / 2) * el.clientHeight]
    }
    walkApi.size = () => [el.clientWidth, el.clientHeight]
    // The view controls that make sense from inside. Fit and zoom belong to the view from outside.
    viewApi.fit = undefined
    viewApi.zoom = undefined
    viewApi.level = undefined
    viewApi.pick = undefined
    viewApi.screen = undefined
    viewApi.scale = undefined
    viewApi.azimuth = () => -walker.yaw
    viewApi.north = () => {
      walker.yaw = 0
    }
    viewApi.ground = (clientX, clientY) => {
      const ray = new THREE.Raycaster()
      ray.setFromCamera(ndcOf(clientX, clientY), camera)
      return floorUnder(ray)
    }
    // Show: go and stand where the place can be seen, a few steps back, and face it.
    viewApi.focus = (spot) => {
      const at = viewSpot(live.current.all, spot, walker)
      walkApi.jump?.(at.x, at.y, at.yaw)
      walker.pitch = 0
    }

    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', rest)
      walkApi.jump = undefined
      walkApi.walkTo = undefined
      walkApi.screen = undefined
      walkApi.size = undefined
      viewApi.focus = undefined
      viewApi.north = undefined
      viewApi.ground = undefined
      viewApi.azimuth = undefined
    }
  }, [camera, gl, three, store])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const k = keys.current
    const { all } = live.current
    walker.yaw += ((k.has('arrowleft') ? 1 : 0) - (k.has('arrowright') ? 1 : 0)) * TURN * dt
    const forth = (k.has('arrowup') || k.has('w') ? 1 : 0) - (k.has('arrowdown') || k.has('s') ? 1 : 0)
    const side = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0)
    if (forth || side) {
      // Stepping with the keys ends a walk to a clicked spot.
      glide.current = null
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
    const g = glide.current
    if (g) {
      const dx = g.x - walker.x
      const dy = g.y - walker.y
      const left = Math.hypot(dx, dy)
      if (left < 40) glide.current = null
      else {
        // Quick across the room, soft over the last steps.
        const far = Math.min(left, Math.min(GLIDE, Math.max(700, left * 3.2)) * dt)
        const [nx, ny] = step(all, walker.x, walker.y, (dx / left) * far, (dy / left) * far)
        // Stopped by something: this is as far as the walk goes.
        if (Math.hypot(nx - walker.x, ny - walker.y) < far * 0.15) glide.current = null
        walker.x = nx
        walker.y = ny
      }
    }
    camera.position.set(walker.x * M, walker.eye * M, walker.y * M)
    camera.rotation.set(walker.pitch, walker.yaw, 0, 'YXZ')
  })

  return null
}
