// Lets buttons outside the 3D canvas drive it, and lets the server ask for screenshots.

export type Angle = 'iso' | 'front' | 'back' | 'left' | 'right' | 'top' | 'current'

export const viewApi: {
  fit?: () => void
  zoom?: (k: number) => void
  azimuth?: () => number
  /** How zoomed in the view is: 1 is the whole design on screen. */
  level?: () => number
  /** Turn the view to face north. Only where the view can turn. */
  north?: () => void
  /** Plan point (mm) on the floor under a screen point, in the 3D view. */
  ground?: (clientX: number, clientY: number) => [number, number] | null
  planSvg?: () => SVGSVGElement | null
  /** Move the view to a place on the plan (mm), close enough to see it well. */
  focus?: (spot: { x: number; y: number; w: number; d: number }, close?: boolean) => void
  /** Which part is under a screen point. */
  pick?: (clientX: number, clientY: number) => string | null
  /** How many mm one screen pixel covers, where the view is looking. */
  scale?: () => number
  /** Where a plan point (mm, on the floor) is on screen. */
  screen?: (p: [number, number]) => [number, number] | null
} = {}

if (import.meta.env.DEV && typeof window !== 'undefined')
  (window as unknown as { __makeroomView: typeof viewApi }).__makeroomView = viewApi
