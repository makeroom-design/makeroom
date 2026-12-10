// The Plan tab: the app's own plan drawing of the flat as the scene has it. Loaded only when a visitor
// opens the tab, since it brings the drawing code with it.

import type { Problem, Scene } from '@makeroom/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fitBox, PlanDrawing } from '../../../web/src/editor/PlanView'

/** The part of the plan the picture shows, in mm. It is fitted to the finished flat and does not move. */
export function planBox(whole: Scene, width: number, height: number) {
  return fitBox(whole, width / height, width < 480 ? 1.62 : 1.5)
}

/** Draw the plan into an svg element, the way the app draws it for its own pictures. */
export function drawPlan(
  svg: SVGSVGElement,
  whole: Scene,
  scene: Scene,
  problems: Problem[],
  width: number,
  height: number,
) {
  const box = planBox(whole, width, height)
  svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`)
  // The drawing's lettering is sized for a full window. In a phone's small picture it is drawn smaller,
  // and the two outside measures are left off to make room.
  const small = width < 480
  svg.innerHTML = renderToStaticMarkup(
    createElement(PlanDrawing, {
      scene,
      k: (box.w / width) * (small ? 0.55 : 1),
      selected: null,
      problems,
      roomNames: true,
      dims: !small,
    }),
  )
}
