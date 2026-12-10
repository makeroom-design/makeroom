import { buildScene, parseMakeRoom } from '@makeroom/engine'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { FOV, fitCamera, frontWalls, geometryFor, M, materialFor } from './editor/three-parts'

/** How long a wall takes to fade, in seconds, and how solid a see-through wall is. As in the editor. */
const FADE = 0.18
const CLEAR = 0.2

import { TEMPLATES } from './local/templates'
import { registry } from './registry'

/**
 * The sample 2BHK, live, for the first screen. People can turn it before they choose a folder, so they
 * see what Make Room makes before any setup. Look only: nothing here can be edited or saved.
 */
export function SamplePreview() {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = host.current
    const markup = TEMPLATES.find((t) => t.id === '2bhk')?.markup
    if (!el || !markup) return
    const scene = buildScene(parseMakeRoom(markup), registry)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true
    el.appendChild(renderer.domElement)

    const world = new THREE.Scene()
    const b = scene.bounds
    const middle = new THREE.Vector3((b.x + b.w / 2) * M, 0, (b.y + b.d / 2) * M)
    world.add(new THREE.HemisphereLight('#ffffff', '#d8d2c4', 1.35))
    const sun = new THREE.DirectionalLight('#ffffff', 1.5)
    sun.position.set(middle.x + 12, 22, middle.z + 8)
    sun.target.position.copy(middle)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    const span = Math.max(b.w, b.d) * M
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span })
    sun.shadow.bias = -0.0004
    world.add(sun, sun.target)

    // Walls between the room and the eye turn see-through, fading as the home is turned. As in the app.
    const walls: { wallId: string; full: THREE.Mesh; mat: THREE.MeshStandardMaterial; level?: number }[] = []
    const geos: THREE.BufferGeometry[] = []
    const mats: THREE.Material[] = []
    const mesh = (s: (typeof scene.solids)[number]) => {
      const g = geometryFor(s)
      if (!g) return null
      geos.push(g.geo)
      const m = new THREE.Mesh(g.geo, materialFor(s.material))
      m.position.copy(g.pos)
      m.rotation.set(g.rotX, g.rotY, 0, 'YXZ')
      m.castShadow = !s.material.startsWith('glass')
      m.receiveShadow = true
      world.add(m)
      return m
    }
    for (const s of scene.solids) {
      const full = mesh(s)
      if (!full || !s.wallId) continue
      const mat = (full.material as THREE.MeshStandardMaterial).clone()
      mat.userData.base = mat.opacity
      mat.userData.seeThrough = mat.transparent
      // Blending is decided when a material is first drawn, so it's on from the start even while solid.
      mat.transparent = true
      full.material = mat
      mats.push(mat)
      walls.push({ wallId: s.wallId, full, mat })
    }

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 2000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableZoom = false
    controls.enablePan = false

    const clock = new THREE.Clock()
    let frame = 0
    const draw = () => {
      frame = 0
      const front = frontWalls(scene, camera, controls.target, 'front')
      // After a pause the clock has run on; count that first frame as one ordinary frame.
      const step = Math.min(1, Math.min(clock.getDelta(), 1 / 30) / FADE)
      let moving = false
      for (const w of walls) {
        const want = front.has(w.wallId) ? CLEAR : 1
        const was = w.level ?? want
        const now = was < want ? Math.min(want, was + step) : Math.max(want, was - step)
        w.level = now
        w.mat.opacity = w.mat.userData.base * now
        w.mat.depthWrite = now >= 1 && !w.mat.userData.seeThrough
        w.full.castShadow = now > 0.5 && !w.mat.userData.seeThrough
        if (now !== want) moving = true
      }
      renderer.render(world, camera)
      // Keep drawing only while a wall is still fading.
      if (moving) frame = requestAnimationFrame(draw)
    }
    const size = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (!width || !height) return
      renderer.setSize(width, height)
      const eye = camera.position.clone().sub(controls.target)
      fitCamera(camera, controls, scene, { width, height }, eye.lengthSq() ? eye.normalize() : undefined)
      draw()
    }
    controls.addEventListener('change', () => {
      if (!frame) draw()
    })
    const watch = new ResizeObserver(size)
    watch.observe(el)
    size()
    // Keep the bird's-eye tilt and let people spin the home sideways only, so it never ends up edge-on.
    controls.minPolarAngle = controls.maxPolarAngle = controls.getPolarAngle()

    return () => {
      watch.disconnect()
      cancelAnimationFrame(frame)
      controls.dispose()
      for (const m of mats) m.dispose()
      for (const g of geos) g.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return <div className="sample-preview" ref={host} />
}
