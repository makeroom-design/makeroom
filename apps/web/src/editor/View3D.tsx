import { findNode, formatLength, type Scene, type WorldSolid } from '@makeroom/engine'
import { OrbitControls } from '@react-three/drei'
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'

// drei's controls type lives in three-stdlib, which isn't a direct dependency.
type OrbitImpl = any

import * as THREE from 'three'
import { withoutFurniture } from './bare'
import { moveAttrs, moveManyAttrs, newPartInput, snapMove } from './editing'
import { dropPoint, ghostScene, placingType } from './ghost'
import { type EditorStore, useEditor } from './store'
import {
  BG,
  CUT_HEIGHT,
  FOV,
  fitCamera,
  frontWalls,
  geometryFor,
  lookOf,
  M,
  materialFor,
  mmPerPixel,
} from './three-parts'
import { snapTurn, turnHandle } from './tools'
import { viewApi } from './view-api'
import { WalkLight } from './WalkLight'
import { WalkRig } from './WalkRig'

const ACCENT = '#2F7F73'

interface MeshInfo {
  key: string
  solid: WorldSolid
  geo: THREE.BufferGeometry
  pos: THREE.Vector3
  rotY: number
  rotX: number
  /** Set for wall pieces: which wall, and whether this is the low cut-away copy. */
  wallId?: string
  low?: boolean
  /** Tall wall pieces get their own material, so each can fade as the camera turns. */
  fade?: THREE.MeshStandardMaterial
}

/** How far above the floor a part floats before it's dropped, in meters. */
const LIFT = 0.28
/** How long a part takes to settle once it's put down, in seconds. */
const SETTLE = 0.26

/** How long a wall takes to fade, in seconds. */
const FADE = 0.18
/** How solid a see-through wall is. Enough to read as a wall, not enough to hide the room. */
const CLEAR = 0.2

function buildMeshes(scene: Scene): MeshInfo[] {
  const out: MeshInfo[] = []
  scene.solids.forEach((s, i) => {
    const full = geometryFor(s, undefined, lookOf(scene, s))
    if (full) {
      let fade: THREE.MeshStandardMaterial | undefined
      if (s.wallId) {
        fade = materialFor(s.material).clone()
        fade.userData.base = fade.opacity
        fade.userData.seeThrough = fade.transparent
        // Blending is decided when a material is first drawn, so it's on from the start even while solid.
        fade.transparent = true
        // The tall piece sits exactly on its low copy while it fades; draw it a hair in front.
        fade.polygonOffset = true
        fade.polygonOffsetFactor = -1
        fade.polygonOffsetUnits = -1
      }
      out.push({ key: `${i}`, solid: s, ...full, wallId: s.wallId, fade })
    }
    if (s.wallId) {
      const low = geometryFor(s, CUT_HEIGHT, lookOf(scene, s))
      if (low) out.push({ key: `${i}-low`, solid: s, ...low, wallId: s.wallId, low: true })
    }
  })
  return out
}

/** Which walls face the camera and should be shown cut low. */

/**
 * Getting around the view from outside, the way maps and design tools do it: two fingers on a trackpad
 * slide the design, a pinch or a mouse wheel zooms, and a double-click on a room brings it to the middle.
 */
function Roam({ store, scene }: { store: EditorStore; scene: Scene }) {
  const { camera, gl } = useThree()
  const controls = useThree((s) => s.controls) as unknown as OrbitImpl | null
  const live = useRef(scene)
  live.current = scene
  useEffect(() => {
    const el = gl.domElement
    const frame = el.parentElement
    if (!frame || !controls) return
    /** What the wheel is doing right now, so one stray reading can't flip a slide into a zoom. */
    let doing: 'slide' | 'zoom' | null = null
    let last = 0
    const wheel = (e: WheelEvent) => {
      if (e.target !== el) return
      // A pinch arrives as a wheel with Ctrl held. That, and Cmd with the wheel, always zoom.
      if (e.ctrlKey || e.metaKey) return
      // A mouse wheel turns in whole notches. A trackpad sends a stream of small, uneven steps.
      const notch = Math.abs((e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0)
      const wheelLike = e.deltaMode !== 0 || (e.deltaX === 0 && notch >= 120 && notch % 120 === 0)
      const now = performance.now()
      if (now - last > 300) doing = null
      last = now
      doing ??= wheelLike ? 'zoom' : 'slide'
      if (doing === 'zoom') return
      e.preventDefault()
      e.stopPropagation()
      // One pixel of scroll moves the design one pixel on screen, at the distance the view looks at.
      const cam = camera as THREE.PerspectiveCamera
      const dist = cam.position.distanceTo(controls.target)
      const perPixel = (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / (el.clientHeight || 1)
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0)
      const up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1)
      const move = right.multiplyScalar(e.deltaX * perPixel).add(up.multiplyScalar(-e.deltaY * perPixel))
      cam.position.add(move)
      controls.target.add(move)
      controls.update()
    }
    const twice = (e: MouseEvent) => {
      if (e.target !== el || store.state.tool !== 'select') return
      const sc = live.current
      const id = viewApi.pick?.(e.clientX, e.clientY)
      const part = id ? sc.parts.get(id) : undefined
      const roomId = part?.category === 'room' ? part.id : part?.roomId
      let room = sc.rooms.find((r) => r.id === roomId)
      if (!room) {
        const at = viewApi.ground?.(e.clientX, e.clientY)
        if (at)
          room = sc.rooms.find(
            (r) => at[0] >= r.x && at[0] <= r.x + r.w && at[1] >= r.y && at[1] <= r.y + r.d,
          )
      }
      // A room comes to the middle. Empty space shows the whole design again.
      if (room) viewApi.focus?.(room, true)
      else viewApi.fit?.()
    }
    frame.addEventListener('wheel', wheel, { capture: true, passive: false })
    el.addEventListener('dblclick', twice)
    return () => {
      frame.removeEventListener('wheel', wheel, { capture: true })
      el.removeEventListener('dblclick', twice)
    }
  }, [camera, gl, controls, store])
  return null
}

/** What a click selects: the part itself, or the group it sits in. Walls and rooms stay themselves. */
export function pickable(scene: Scene, id: string): string {
  let part = scene.parts.get(id)
  if (!part || part.category === 'structure' || part.category === 'room') return id
  while (part.parentId && scene.parts.get(part.parentId)?.category === 'group' && part.parentId !== 'walls')
    part = scene.parts.get(part.parentId)!
  return part.id
}

function Meshes({ store, scene }: { store: EditorStore; scene: Scene }) {
  const meshes = useMemo(() => buildMeshes(scene), [scene])
  const groupRef = useRef<THREE.Group>(null)
  const controls = useThree((s) => s.controls) as unknown as OrbitImpl | null
  /** How tall each wall piece is showing right now: 1 is full height, 0 is cut low. */
  const shown = useRef(new Map<string, number>())
  const cut = useEditor(store, (s) => s.cut)
  const landed = useEditor(store, (s) => s.landed)
  /** The part just put down and everything inside it: these settle onto the floor. */
  const landing = useMemo(() => {
    const ids = new Set<string>()
    if (!landed) return ids
    ids.add(landed.id)
    let grew = true
    while (grew) {
      grew = false
      for (const p of scene.parts.values())
        if (p.parentId && ids.has(p.parentId) && !ids.has(p.id)) {
          ids.add(p.id)
          grew = true
        }
    }
    return ids
  }, [landed, scene])

  useEffect(
    () => () => {
      for (const m of meshes) {
        m.geo.dispose()
        m.fade?.dispose()
      }
    },
    [meshes],
  )

  useFrame(({ camera }, delta) => {
    if (meshes.length && !performance.getEntriesByName('makeroom:first-frame').length)
      performance.mark('makeroom:first-frame')
    if (!groupRef.current) return
    if (landed) {
      // Set the new part down: it drops the last of the way and stops softly.
      const t = Math.min(1, (performance.now() - landed.at) / (SETTLE * 1000))
      const up = LIFT * (1 - t) ** 3
      for (const child of groupRef.current.children) {
        const info = child.userData as MeshInfo
        if (landing.has(info.solid.nodeId)) child.position.y = info.pos.y + up
      }
      if (t >= 1) store.set({ landed: null })
    }
    const target = controls?.target ?? new THREE.Vector3()
    // See-through walls are picked the same way as low ones; they just stay full height.
    const clear = cut === 'clear'
    // From inside, every wall stands at full height.
    const front =
      store.state.view === 'walk'
        ? new Set<string>()
        : frontWalls(scene, camera, target, clear ? 'front' : cut)
    const step = Math.min(1, delta / FADE)
    const levels = shown.current
    // Tall pieces first: each moves toward full height or cut low, a little every frame.
    for (const child of groupRef.current.children) {
      const info = child.userData as MeshInfo
      if (!info.wallId || info.low || !info.fade) continue
      const inFront = front.has(info.wallId)
      const want = inFront ? (clear ? CLEAR : 0) : 1
      // A wall seen for the first time starts where it belongs, so nothing fades when a design opens.
      const was = levels.get(info.key) ?? want
      const now = was < want ? Math.min(want, was + step) : Math.max(want, was - step)
      levels.set(info.key, now)
      const mat = info.fade
      mat.opacity = mat.userData.base * now
      mat.depthWrite = now >= 1 && !mat.userData.seeThrough
      child.visible = now > 0.001
      child.castShadow = now > 0.5 && !info.solid.material.startsWith('glass')
      // A wall on its way out must not catch clicks meant for what's behind it.
      child.raycast = inFront ? () => {} : THREE.Mesh.prototype.raycast
    }
    // The low copy shows whenever its tall piece isn't fully there.
    for (const child of groupRef.current.children) {
      const info = child.userData as MeshInfo
      if (!info.wallId || !info.low) continue
      const level = levels.get(info.key.replace(/-low$/, '')) ?? 1
      child.visible = !clear && level < 1
      child.raycast = !clear && front.has(info.wallId) ? THREE.Mesh.prototype.raycast : () => {}
    }
  })

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    // In the walk view a press looks around or walks; parts aren't dragged from there.
    if (e.button !== 0 || store.state.tool !== 'select' || store.state.view === 'walk') return
    const info = e.object.userData as MeshInfo
    const id = pickable(scene, info.solid.nodeId)
    const part = scene.parts.get(id)
    const start = viewApi.ground?.(e.clientX, e.clientY)
    const doc = store.state.doc
    if (!start || !doc) return
    // With several parts selected, dragging any one of them moves them all.
    if (store.state.many.includes(info.solid.nodeId) || store.state.many.includes(id)) {
      e.stopPropagation()
      if (controls) controls.enabled = false
      const roots = store.manyRoots()
      let all: Record<string, Record<string, string>> | null = null
      const moveAll = (ev: PointerEvent) => {
        const p = viewApi.ground?.(ev.clientX, ev.clientY)
        if (!p) return
        const dx = p[0] - start[0]
        const dy = p[1] - start[1]
        if (!all && Math.hypot(dx, dy) < 60) return
        all = moveManyAttrs(doc, scene, roots, dx, dy, ev.shiftKey)
        store.set({ preview: all })
      }
      const upAll = () => {
        window.removeEventListener('pointermove', moveAll)
        window.removeEventListener('pointerup', upAll)
        if (controls) controls.enabled = true
        const moved = all
        if (!moved) return
        void store
          .ops(Object.entries(moved).map(([part, attrs]) => ({ op: 'update', id: part, attrs })))
          .then(() => store.set({ preview: null }))
      }
      window.addEventListener('pointermove', moveAll)
      window.addEventListener('pointerup', upAll)
      return
    }
    if (id !== store.state.selected || !part || part.locked || part.category === 'room') return
    e.stopPropagation()
    if (controls) controls.enabled = false
    let attrs: Record<string, string> | null = null
    let moved = false
    const mmPerPx = mmPerPixel(
      e.camera,
      controls?.target ?? new THREE.Vector3(),
      (e.nativeEvent.target as HTMLElement).clientHeight,
    )
    const move = (ev: PointerEvent) => {
      const p = viewApi.ground?.(ev.clientX, ev.clientY)
      if (!p) return
      const dx = p[0] - start[0]
      const dy = p[1] - start[1]
      if (!moved && Math.hypot(dx, dy) < 4 * mmPerPx) return
      moved = true
      const [sx, sy] = ev.shiftKey ? [dx, dy] : snapMove(scene, id, dx, dy, mmPerPx)
      attrs = moveAttrs(doc, scene, id, sx, sy)
      if (attrs) store.set({ preview: { [id]: attrs } })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (controls) controls.enabled = true
      if (moved && attrs) void store.update(id, attrs).then(() => store.set({ preview: null }))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4 || store.state.view === 'walk') return
    e.stopPropagation()
    const info = e.object.userData as MeshInfo
    // A click on one of several selected parts keeps them selected; it may be the end of a drag.
    if (store.state.many.includes(info.solid.nodeId)) return
    store.select(pickable(scene, info.solid.nodeId))
  }

  return (
    <group ref={groupRef}>
      {meshes.map((m) => (
        <mesh
          key={m.key}
          geometry={m.geo}
          material={m.fade ?? materialFor(m.solid.material)}
          position={m.pos}
          rotation={[m.rotX, m.rotY, 0, 'YXZ']}
          userData={m}
          visible={!m.low}
          castShadow={!m.solid.material.startsWith('glass')}
          receiveShadow
          onClick={onClick}
          onPointerDown={onPointerDown}
          onPointerOver={(e) => {
            e.stopPropagation()
            document.body.style.cursor = 'pointer'
          }}
          onPointerOut={() => {
            document.body.style.cursor = ''
          }}
        />
      ))}
    </group>
  )
}

/** Outlines what is selected. From inside a room a thin outline is easy to miss, so it is tinted too. */
function Selection({ scene, picked, tint }: { scene: Scene; picked: string[]; tint?: boolean }) {
  const lines = useMemo(() => {
    if (!picked.length) return []
    const ids = new Set(picked)
    // Selecting a group outlines what it holds too.
    for (const p of scene.parts.values())
      if (p.parentId && ids.has(p.parentId) && scene.parts.get(p.parentId)?.category === 'group')
        ids.add(p.id)
    return scene.solids
      .filter((s) => ids.has(s.nodeId))
      .map((s) => geometryFor(s))
      .filter((g): g is NonNullable<typeof g> => !!g)
      .map((g) => ({ ...g, edges: new THREE.EdgesGeometry(g.geo) }))
  }, [scene, picked])
  useEffect(
    () => () => {
      for (const l of lines) {
        l.geo.dispose()
        l.edges.dispose()
      }
    },
    [lines],
  )
  return (
    <group renderOrder={10}>
      {lines.map((l, i) => (
        <lineSegments
          key={i}
          geometry={l.edges}
          position={l.pos}
          rotation={[l.rotX, l.rotY, 0, 'YXZ']}
          renderOrder={10}
        >
          <lineBasicMaterial color={ACCENT} depthTest={false} transparent opacity={0.95} />
        </lineSegments>
      ))}
      {tint &&
        lines.map((l, i) => (
          <mesh
            key={`tint-${i}`}
            geometry={l.geo}
            position={l.pos}
            rotation={[l.rotX, l.rotY, 0, 'YXZ']}
            scale={1.004}
            renderOrder={9}
            raycast={() => {}}
          >
            <meshBasicMaterial color={ACCENT} transparent opacity={0.3} depthWrite={false} />
          </mesh>
        ))}
    </group>
  )
}

interface Tag {
  key: string
  x: number
  y: number
  z: number
  kind: 'room' | 'gap'
  title: string
  sub?: string
}

function tagsFor(
  scene: Scene,
  problems: { at?: { from: [number, number]; to: [number, number] } }[],
  roomNames: boolean,
): Tag[] {
  const tags: Tag[] = []
  if (roomNames)
    for (const r of scene.rooms.filter((r) => r.label))
      tags.push({
        key: r.id,
        x: (r.x + r.w / 2) * M,
        y: 0.05,
        z: (r.y + r.d / 2) * M,
        kind: 'room',
        title: r.name,
        sub: `${formatLength(r.w, scene.units)} × ${formatLength(r.d, scene.units)}`,
      })
  problems.forEach((p, i) => {
    if (!p.at) return
    const { from, to } = p.at
    tags.push({
      key: `gap${i}`,
      x: ((from[0] + to[0]) / 2) * M,
      y: 0.05,
      z: ((from[1] + to[1]) / 2) * M,
      kind: 'gap',
      title: formatLength(Math.hypot(to[0] - from[0], to[1] - from[1]), scene.units),
    })
  })
  return tags
}

/** Room names and gap sizes, drawn as plain HTML over the canvas and moved every frame. */
function TagSync({ tags, layer }: { tags: Tag[]; layer: React.RefObject<HTMLDivElement | null> }) {
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    const el = layer.current
    if (!el) return
    tags.forEach((t, i) => {
      const node = el.children[i] as HTMLElement | undefined
      if (!node) return
      v.set(t.x, t.y, t.z).project(camera)
      node.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -50%)`
    })
  })
  return null
}

function Gaps({ store }: { store: EditorStore }) {
  const problems = useEditor(store, (s) => s.problems)
  const lines = useMemo(
    () =>
      problems
        .filter((p) => p.at)
        .map((p) =>
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(p.at!.from[0] * M, 0.02, p.at!.from[1] * M),
            new THREE.Vector3(p.at!.to[0] * M, 0.02, p.at!.to[1] * M),
          ]),
        ),
    [problems],
  )
  return (
    <>
      {lines.map((geo, i) => (
        <lineSegments key={i} geometry={geo} renderOrder={11}>
          <lineBasicMaterial color="#C9862F" depthTest={false} />
        </lineSegments>
      ))}
    </>
  )
}

/**
 * The part being placed, floating under the pointer with its shadow on the floor where it will land.
 * It reads as held in the air and about to be set down.
 */
function DropGhost({ store }: { store: EditorStore }) {
  const type = useEditor(store, placingType)
  const at = useEditor(store, (s) => s.dropAt)
  const doc = useEditor(store, (s) => s.doc)
  const ghost = useMemo(() => (type && doc ? ghostScene(type, doc) : null), [type, doc])
  const floating = useRef<THREE.Group>(null)
  const pieces = useMemo(() => {
    if (!ghost) return []
    return ghost.solids.flatMap((s) => {
      const g = geometryFor(s)
      if (!g) return []
      const mat = materialFor(s.material).clone()
      mat.transparent = true
      mat.opacity = Math.min(mat.opacity, 0.9)
      return [{ ...g, mat }]
    })
  }, [ghost])
  useEffect(
    () => () => {
      for (const p of pieces) {
        p.geo.dispose()
        p.mat.dispose()
      }
    },
    [pieces],
  )
  // A slow bob, so the part reads as held, not placed.
  useFrame(({ clock }) => {
    if (floating.current) floating.current.position.y = LIFT + Math.sin(clock.elapsedTime * 3.2) * 0.02
  })
  if (!ghost || !at) return null
  const b = ghost.bounds
  const cx = (b.x + b.w / 2) * M
  const cz = (b.y + b.d / 2) * M
  const w = Math.max(b.w * M, 0.3)
  const d = Math.max(b.d * M, 0.3)
  // Nothing here takes clicks: the click has to reach the floor to place the part.
  const through = () => null
  return (
    <group position={[at[0] * M, 0, at[1] * M]}>
      <mesh
        position={[cx, 0.012, cz]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[w * 1.15, d * 1.15, 1]}
        raycast={through}
      >
        <circleGeometry args={[0.5, 48]} />
        <meshBasicMaterial color="#23282B" transparent opacity={0.2} depthWrite={false} />
      </mesh>
      <mesh position={[cx, 0.014, cz]} rotation={[-Math.PI / 2, 0, 0]} scale={[w, d, 1]} raycast={through}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color={ACCENT} transparent opacity={0.16} depthWrite={false} />
      </mesh>
      <lineLoop position={[cx, 0.016, cz]} raycast={through}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[
              new Float32Array([-w / 2, 0, -d / 2, w / 2, 0, -d / 2, w / 2, 0, d / 2, -w / 2, 0, d / 2]),
              3,
            ]}
          />
        </bufferGeometry>
        <lineBasicMaterial color={ACCENT} />
      </lineLoop>
      <group ref={floating} position={[0, LIFT, 0]}>
        {pieces.map((p, i) => (
          <mesh
            key={i}
            geometry={p.geo}
            material={p.mat}
            position={p.pos}
            rotation={[p.rotX, p.rotY, 0, 'YXZ']}
            raycast={through}
            renderOrder={20}
          />
        ))}
      </group>
    </group>
  )
}

/**
 * The turn handle of the selected part: a stalk out of its back edge with a knob to drag, as in the plan.
 * It lies on the floor and draws over everything, so it can always be reached.
 */
function TurnHandle({ store, scene }: { store: EditorStore; scene: Scene }) {
  const selected = useEditor(store, (s) => s.selected)
  const tool = useEditor(store, (s) => s.tool)
  const controls = useThree((s) => s.controls) as unknown as OrbitImpl | null
  const size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera)
  const knob = useRef<THREE.Group>(null)
  const line = useMemo(() => {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()])
    const mat = new THREE.LineBasicMaterial({ color: ACCENT, depthTest: false, transparent: true })
    const l = new THREE.Line(geo, mat)
    l.renderOrder = 30
    l.raycast = () => {}
    return l
  }, [])
  useEffect(
    () => () => {
      line.geometry.dispose()
      line.material.dispose()
    },
    [line],
  )
  const can = tool === 'select' && selected ? turnHandle(scene, selected, 1) !== null : false

  // The handle keeps the same size on screen however far the camera is.
  useFrame(() => {
    if (!can || !selected || !knob.current) return
    const k = mmPerPixel(camera, controls?.target ?? new THREE.Vector3(), size.height)
    const h = turnHandle(scene, selected, k)
    if (!h) return
    const y = 0.03
    knob.current.position.set(h.at[0] * M, y, h.at[1] * M)
    knob.current.scale.setScalar(k * M)
    knob.current.quaternion.copy(camera.quaternion)
    const pos = line.geometry.attributes.position as THREE.BufferAttribute
    pos.setXYZ(0, h.from[0] * M, y, h.from[1] * M)
    pos.setXYZ(1, h.at[0] * M, y, h.at[1] * M)
    pos.needsUpdate = true
  })

  if (!can || !selected) return null
  return (
    <>
      <primitive object={line} />
      <group ref={knob} renderOrder={31}>
        <mesh renderOrder={31} raycast={() => null}>
          <circleGeometry args={[6.5, 32]} />
          <meshBasicMaterial color={ACCENT} depthTest={false} transparent />
        </mesh>
        <mesh renderOrder={32} raycast={() => null}>
          <circleGeometry args={[4.6, 32]} />
          <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
        </mesh>
      </group>
    </>
  )
}

/**
 * Start turning the selected part if the press is on its turn handle. The handle draws over everything,
 * so the press is checked on screen, before the 3D scene gets it: whatever is behind the knob can't take it.
 */
function grabTurnHandle(store: EditorStore, e: React.PointerEvent): boolean {
  const { selected, scene, doc, tool } = store.state
  if (e.button !== 0 || e.shiftKey || tool !== 'select' || !selected || !scene || !doc) return false
  const k = viewApi.scale?.()
  const h = k ? turnHandle(scene, selected, k) : null
  const at = h && viewApi.screen?.(h.at)
  const f = scene.parts.get(selected)?.footprint
  const start = viewApi.ground?.(e.clientX, e.clientY)
  if (!at || !f || !start || Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 12) return false
  e.stopPropagation()
  e.preventDefault()
  const base = Number(findNode(doc, selected)?.attrs.rotate ?? 0) || 0
  const from = Math.atan2(start[1] - f.cy, start[0] - f.cx)
  let deg = base
  const move = (ev: PointerEvent) => {
    ev.stopPropagation()
    const p = viewApi.ground?.(ev.clientX, ev.clientY)
    if (!p) return
    const swept = ((Math.atan2(p[1] - f.cy, p[0] - f.cx) - from) * 180) / Math.PI
    deg = snapTurn(base + swept, ev.shiftKey)
    store.set({ preview: { [selected]: { rotate: String(deg) } } })
  }
  const up = (ev: PointerEvent) => {
    ev.stopPropagation()
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('pointerup', up, true)
    // The click that ends the drag must not clear the selection.
    const swallow = (c: MouseEvent) => c.stopPropagation()
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, true), 300)
    if (deg !== base)
      void store.update(selected, { rotate: String(deg) }).then(() => store.set({ preview: null }))
    else store.set({ preview: null })
  }
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', up, true)
  return true
}

function CameraRig({ store, scene }: { store: EditorStore; scene: Scene }) {
  const { camera, size, gl, scene: three } = useThree()
  const controls = useThree((s) => s.controls) as unknown as OrbitImpl | null
  const fitted = useRef(false)
  /** How far the camera sits when the whole design fits. Zoom is measured against it. */
  const fitDist = useRef(0)
  /** A move of the view in progress: where it looks and how far away, from and to. */
  const glide = useRef<{
    t: number
    from: THREE.Vector3
    to: THREE.Vector3
    fromDist: number
    toDist: number
    dir: THREE.Vector3
  } | null>(null)

  useFrame(({ controls: c }, delta) => {
    const g = glide.current
    if (g && c) {
      g.t = Math.min(1, g.t + delta / 0.32)
      // Ease out: quick to start, soft to stop.
      const e = 1 - (1 - g.t) ** 3
      const target = g.from.clone().lerp(g.to, e)
      const dist = g.fromDist + (g.toDist - g.fromDist) * e
      ;(c as OrbitImpl).target.copy(target)
      camera.position.copy(target.clone().add(g.dir.clone().setLength(dist)))
      ;(c as OrbitImpl).update()
      if (g.t >= 1) glide.current = null
    }
    if (!fitted.current && c && scene.solids.length && size.width > 0) {
      fitCamera(camera as THREE.PerspectiveCamera, c as OrbitImpl, scene, size)
      fitted.current = true
      fitDist.current = camera.position.distanceTo((c as OrbitImpl).target)
    }
  })

  // The 3D view stays loaded behind the plan. Only the view on screen answers the view controls.
  const view = useEditor(store, (s) => s.view)

  useEffect(() => {
    // For looking at the 3D scene from the console while developing.
    if (import.meta.env.DEV) (window as any).__makeroomThree = { camera, controls, scene: three }
    if (view !== '3d') return
    viewApi.fit = () => {
      fitCamera(camera as THREE.PerspectiveCamera, controls, store.previewScene() ?? scene, size)
      if (controls) fitDist.current = camera.position.distanceTo(controls.target)
    }
    viewApi.level = () => {
      const dist = camera.position.distanceTo(controls?.target ?? new THREE.Vector3())
      return fitDist.current && dist ? fitDist.current / dist : 1
    }
    viewApi.north = () => {
      // Swing the camera round to the south side, keeping its height and distance, so north is up.
      const t = controls?.target ?? new THREE.Vector3()
      const flat = Math.hypot(camera.position.x - t.x, camera.position.z - t.z)
      camera.position.set(t.x, camera.position.y, t.z + flat)
      controls?.update()
    }
    viewApi.zoom = (k: number) => {
      // Zooming moves the camera toward or away from what it looks at.
      const t = controls?.target ?? new THREE.Vector3()
      const away = camera.position.clone().sub(t)
      const dist = Math.min(400, Math.max(1, away.length() / k))
      camera.position.copy(t.clone().add(away.setLength(dist)))
      controls?.update()
    }
    viewApi.ground = (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect()
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      )
      const ray = new THREE.Raycaster()
      ray.setFromCamera(ndc, camera)
      const hit = new THREE.Vector3()
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit)) return null
      return [hit.x / M, hit.z / M]
    }
    viewApi.azimuth = () => {
      const t = controls?.target ?? new THREE.Vector3()
      return Math.atan2(camera.position.x - t.x, camera.position.z - t.z)
    }
    viewApi.scale = () =>
      mmPerPixel(camera, controls?.target ?? new THREE.Vector3(), gl.domElement.clientHeight)
    viewApi.focus = (spot, close) => {
      if (!controls) return
      const away = camera.position.clone().sub(controls.target)
      const to = new THREE.Vector3((spot.x + spot.w / 2) * M, 0.6, (spot.y + spot.d / 2) * M)
      // Far enough to see the place with room around it, and never right up against it.
      const radius = Math.max((Math.hypot(spot.w, spot.d) / 2) * M, 1.5)
      // Asked to come close, the place fills most of the view. Otherwise it keeps its surroundings.
      const toDist = (radius / Math.tan(THREE.MathUtils.degToRad(FOV / 2))) * (close ? 1.35 : 2.2)
      glide.current = {
        t: 0,
        from: controls.target.clone(),
        to,
        fromDist: away.length(),
        toDist: Math.min(400, Math.max(2, toDist)),
        dir: away.normalize(),
      }
    }
    const ndcOf = (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect()
      return new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      )
    }
    viewApi.pick = (clientX, clientY) => {
      const group = three.getObjectByName('makeroom-meshes')
      if (!group) return null
      const ray = new THREE.Raycaster()
      ray.setFromCamera(ndcOf(clientX, clientY), camera)
      const hit = ray.intersectObject(group, true).find((h) => h.object.visible)
      const id = (hit?.object.userData as MeshInfo | undefined)?.solid?.nodeId
      return id ? pickable(scene, id) : null
    }
    viewApi.screen = (p) => {
      const rect = gl.domElement.getBoundingClientRect()
      const v = new THREE.Vector3(p[0] * M, 0, p[1] * M).project(camera)
      if (v.z > 1) return null
      return [rect.left + ((v.x + 1) / 2) * rect.width, rect.top + ((1 - v.y) / 2) * rect.height]
    }
  })

  return null
}

export function View3D({ store }: { store: EditorStore }) {
  const base = useEditor(store, (s) => s.scene)
  const preview = useEditor(store, (s) => s.preview)
  const selected = useEditor(store, (s) => s.selected)
  const many = useEditor(store, (s) => s.many)
  const picked = useMemo(() => (many.length ? many : selected ? [selected] : []), [many, selected])
  const furniture = useEditor(store, (s) => s.furniture)
  const soft = useEditor(store, (s) => s.soft)
  // biome-ignore lint/correctness/useExhaustiveDependencies: preview drives the drag preview scene
  const scene = useMemo(() => {
    const all = store.previewScene()
    return all && !furniture ? withoutFurniture(all) : all
  }, [store, base, preview, furniture])
  const all = useEditor(store, (s) => s.problems)
  // Problems are mostly about furniture, so they stay out of the way while it's hidden.
  const problems = useMemo(() => (furniture ? all : []), [furniture, all])
  const roomNames = useEditor(store, (s) => s.roomNames)
  const walking = useEditor(store, (s) => s.view === 'walk')
  // Room names and gap tags are for the view from outside; inside, the room is named in the corner.
  const tags = useMemo(
    () => (scene && !walking ? tagsFor(scene, problems, roomNames) : []),
    [scene, problems, roomNames, walking],
  )
  const tagLayer = useRef<HTMLDivElement>(null)
  const placing = useEditor(store, placingType)
  /** While a part is being placed, keep track of where on the floor the pointer is. */
  const hoverAt = (clientX: number, clientY: number) => {
    const sc = store.state.scene
    if (!sc || !placingType(store.state)) return
    const p = viewApi.ground?.(clientX, clientY)
    if (!p) return
    const at = dropPoint(sc, p)
    const was = store.state.dropAt
    if (!was || was[0] !== at[0] || was[1] !== at[1]) store.set({ dropAt: at })
  }
  if (!scene) return null
  return (
    <div
      className={`drop-3d${placing ? ' placing' : ''}`}
      onPointerDownCapture={(e) => !walking && grabTurnHandle(store, e)}
      onPointerMove={(e) => hoverAt(e.clientX, e.clientY)}
      onPointerLeave={() => store.state.dropAt && store.set({ dropAt: null })}
      onDragLeave={() => store.state.dropAt && store.set({ dropAt: null })}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('application/x-makeroom-part')) return
        e.preventDefault()
        hoverAt(e.clientX, e.clientY)
      }}
      onDrop={(e) => {
        const type = e.dataTransfer.getData('application/x-makeroom-part')
        const p = viewApi.ground?.(e.clientX, e.clientY)
        store.set({ dragging: null, dropAt: null })
        if (!type || !p || !store.state.scene) return
        e.preventDefault()
        void store
          .ops([{ op: 'create', input: newPartInput(store.state.scene, type, p) }])
          .then((ids) => ids[0]?.[0] && store.placed(ids[0][0]))
      }}
      onClick={(e) => {
        // The Add part tool: click on the floor to place.
        const type = store.state.adding
        if (store.state.tool !== 'add' || !type || !store.state.scene) return
        const p = viewApi.ground?.(e.clientX, e.clientY)
        if (!p) return
        void store
          .ops([{ op: 'create', input: newPartInput(store.state.scene, type, p) }])
          .then((ids) => ids[0]?.[0] && store.placed(ids[0][0]))
        store.set({ tool: 'select', adding: null, dropAt: null })
      }}
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [20, 20, 20], fov: FOV, near: 0.1, far: 2000 }}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        onPointerMissed={(e) => {
          if (e.type === 'click' && !walking) store.select(null)
        }}
      >
        <color attach="background" args={[BG]} />
        {walking ? (
          <WalkLight scene={scene} soft={soft} />
        ) : (
          <>
            <hemisphereLight args={['#ffffff', '#d8d2c4', 1.35]} />
            <directionalLight
              position={[12, 22, 8]}
              intensity={1.5}
              castShadow
              shadow-mapSize={[2048, 2048]}
              shadow-camera-left={-30}
              shadow-camera-right={30}
              shadow-camera-top={30}
              shadow-camera-bottom={-30}
              shadow-bias={-0.0004}
            />
            <directionalLight position={[-10, 8, -6]} intensity={0.35} />
          </>
        )}
        <group name="makeroom-meshes">
          <Meshes store={store} scene={scene} />
        </group>
        <group name="makeroom-selection">
          <Selection scene={scene} picked={picked} tint={walking} />
        </group>
        {!walking && <Gaps store={store} />}
        {!walking && <TurnHandle store={store} scene={scene} />}
        {!walking && <DropGhost store={store} />}
        {walking && <WalkRig store={store} scene={scene} pick={(id) => pickable(scene, id)} />}
        <TagSync tags={tags} layer={tagLayer} />
        <OrbitControls
          makeDefault
          enableDamping={false}
          maxPolarAngle={Math.PI / 2 - 0.05}
          minDistance={1}
          maxDistance={400}
          screenSpacePanning
          // Zooming goes toward what the pointer is on, so the room you point at comes to you.
          zoomToCursor
        />
        {!walking && <Roam store={store} scene={scene} />}
        <CameraRig store={store} scene={scene} />
      </Canvas>
      <div className="tags3d" ref={tagLayer}>
        {tags.map((t) =>
          t.kind === 'room' ? (
            <div key={t.key} className="room-label">
              <b>{t.title}</b>
              <span>{t.sub}</span>
            </div>
          ) : (
            <div key={t.key} className="gap-tag">
              {t.title}
            </div>
          ),
        )}
      </div>
    </div>
  )
}
