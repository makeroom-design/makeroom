import type { Scene } from '@makeroom/engine'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { walkWorld } from './walk'
import { buildWalkWorld, disposeWalkWorld, ROOF, SKY_LIGHT, WALK_EXPOSURE, walkSky } from './walk-world'

/** The most pixels per point the picture is drawn at while soft shadows are on. */
const SOFT_SHARPNESS = 1.25

/**
 * Light, sky, ceilings and skirting for the walk view. The view from outside keeps its own even light.
 * With soft shadows on, corners and the floor under furniture darken a little, which is most of what
 * makes a room read as a room.
 */
export function WalkLight({ scene, soft }: { scene: Scene; soft: boolean }) {
  const { gl, scene: three } = useThree()
  const world = useMemo(() => buildWalkWorld(walkWorld(scene)), [scene])
  useEffect(() => () => disposeWalkWorld(world), [world])

  // The sky: what is seen through the windows, and where most of the room's fill light comes from.
  useEffect(() => {
    const sky = walkSky(gl)
    const before = {
      background: three.background,
      environment: three.environment,
      strength: three.environmentIntensity,
      exposure: gl.toneMappingExposure,
    }
    three.add(sky.dome)
    three.background = null
    three.environment = sky.light
    three.environmentIntensity = SKY_LIGHT
    gl.toneMappingExposure = WALK_EXPOSURE
    return () => {
      three.remove(sky.dome)
      three.background = before.background
      three.environment = before.environment
      three.environmentIntensity = before.strength
      gl.toneMappingExposure = before.exposure
      sky.dispose()
    }
  }, [gl, three])

  return (
    <>
      <primitive object={world} />
      {soft && <SoftShadows />}
    </>
  )
}

/**
 * Soft shadows: a second pass over the picture that darkens corners and the floor under things. It is
 * its own piece so that turning it off simply takes it away and the usual drawing carries on.
 */
function SoftShadows() {
  const { gl, scene: three, camera, size, viewport } = useThree()
  const composer = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType })
    const c = new EffectComposer(gl, target)
    c.addPass(new RenderPass(three, camera))
    const ao = new GTAOPass(three, camera, 1, 1)
    ao.blendIntensity = 0.9
    ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.3, thickness: 1.2, scale: 1.1, samples: 8 })
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 8 })
    // The roof is there to block the sun and draws nothing. It must not count as something overhead.
    // (These two are the pass's own hooks for what to leave out; they carry an underscore in this version.)
    const pass = ao as unknown as { _overrideVisibility: () => void; _restoreVisibility: () => void }
    const hide = pass._overrideVisibility.bind(ao)
    const show = pass._restoreVisibility.bind(ao)
    let roof: THREE.Object3D | undefined
    pass._overrideVisibility = () => {
      hide()
      roof = three.getObjectByName(ROOF)
      if (roof) roof.visible = false
    }
    pass._restoreVisibility = () => {
      show()
      if (roof) roof.visible = true
    }
    c.addPass(ao)
    c.addPass(new OutputPass())
    return c
  }, [gl, three, camera])
  useEffect(() => () => composer.dispose(), [composer])
  useEffect(() => {
    // The second pass is the costly part, and it costs by the pixel. A sharp screen has four times the
    // pixels of a plain one, so the picture is drawn a little under full sharpness while it is on.
    composer.setPixelRatio(Math.min(viewport.dpr, SOFT_SHARPNESS))
    composer.setSize(size.width, size.height)
  }, [composer, size, viewport.dpr])
  // While this is on the page it does the drawing, in place of the usual single pass.
  useFrame(() => composer.render(), 1)
  return null
}
