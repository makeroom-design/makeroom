// The scene the hero plays: Claude furnishes the two bedroom flat, a person moves the sofa, Claude brings
// the rest of the sitting area along, the app's own check finds a tight walkway, and Claude clears it.
// The order and the timing are written here. What is drawn and what the check says come from the engine.

import { cloneDoc, deleteNode, findNode, type MakeRoomDoc, type Scene, updateNode } from '@makeroom/engine'

export type Who = 'you' | 'claude'

/** A spot in a room, in feet from the room's corner, as the design file has it. */
interface Spot {
  x: number
  y: number
}

export interface Step {
  /** When it starts and how long it takes, in seconds. */
  t: number
  dur: number
  who: Who
  kind: 'add' | 'move'
  id: string
  /** What the cursor says while this goes on. */
  label: string
  from?: Spot
  to?: Spot
}

/** What the person asks for. */
export const PROMPT = 'Furnish this flat for two people.'

const TYPE_AT = 0.5
const PER_LETTER = 0.042
/** Claude starts a moment after the ask is sent. */
const START = TYPE_AT + PROMPT.length * PER_LETTER + 0.7
/** Claude works in bursts: a room's things come quickly, then a pause before the next room. */
const BETWEEN = 0.22
const APPEAR = 0.32
const PAUSE = 0.42

/** The rooms in the order Claude furnishes them. */
const ROOMS: [id: string, name: string][] = [
  ['living', 'the living room'],
  ['master', 'the master bedroom'],
  ['bed2', 'the second bedroom'],
  ['kitchen', 'the kitchen'],
  ['bath1', 'the bathroom'],
  ['bath2', 'the second bathroom'],
  ['balcony', 'the balcony'],
]

const feet = (v: string | undefined) => Number.parseFloat(v ?? '0')

/** A point on the plan in mm, and how high the thing there stands. */
export interface Point {
  x: number
  y: number
  z: number
}

export interface Frame {
  /** How much of the ask has been typed, and whether it has been sent. */
  typed: number
  sent: boolean
  /** Ids that are not in the design yet. */
  absent: string[]
  /** Things that are somewhere other than where the template has them. */
  moved: Map<string, Spot>
  /** Things still settling into place: 0 just added, 1 settled. */
  landing: Map<string, number>
  /** How many steps are over. The check runs again when this changes. */
  settled: number
  cursors: Record<Who, { at: Point; label: string; busy: boolean }>
  /** Claude has work under way or still to come. */
  drawing: boolean
  /** How far the picture has faded out before the scene starts again: 0 clear, 1 gone. */
  veil: number
}

const ease = (p: number) => (p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p))
const mix = (a: number, b: number, p: number) => a + (b - a) * p

export interface Story {
  steps: Step[]
  /** How long one run takes, and where in it the finished flat is on show. */
  length: number
  finished: number
  docAt(frame: Frame): MakeRoomDoc
  frameAt(t: number): Frame
}

/**
 * Write the scene for a design. `full` is the finished template and `scene` is what the engine built
 * from it, used to know where each thing stands.
 */
export function makeStory(full: MakeRoomDoc, scene: Scene): Story {
  const steps: Step[] = []
  let t = START
  for (const [roomId, name] of ROOMS) {
    const room = findNode(full, roomId)
    if (!room) throw new Error(`The template has no room "${roomId}"`)
    for (const child of room.children) {
      steps.push({ t, dur: APPEAR, who: 'claude', kind: 'add', id: child.id, label: `furnishing ${name}` })
      t += BETWEEN
    }
    t += PAUSE
  }
  const spot = (id: string): Spot => {
    const n = findNode(full, id)
    if (!n) throw new Error(`The template has no "${id}"`)
    return { x: feet(n.attrs.x), y: feet(n.attrs.y) }
  }
  const move = (at: number, dur: number, who: Who, id: string, to: Partial<Spot>, label: string) => {
    const from = spot(id)
    steps.push({ t: at, dur, who, kind: 'move', id, label, from, to: { ...from, ...to } })
  }
  // The person slides the sofa up the wall while Claude is busy in the bedrooms.
  const SOFA_AT = START + 6 * BETWEEN + PAUSE + 4 * BETWEEN + 0.5
  const UP = 3.8
  move(SOFA_AT, 2, 'you', 'sofa-1', { y: UP }, 'moving the sofa')
  // Claude sees it and brings the rug, the table and the TV into line with it.
  let after = t + 0.5
  for (const [id, what] of [
    ['rug-1', 'the rug'],
    ['coffee-table-1', 'the coffee table'],
    ['tv-unit-1', 'the TV unit'],
  ] as const) {
    move(after, 0.6, 'claude', id, { y: UP }, `moving ${what}`)
    after += 0.72
  }
  // That leaves too little room to pass the dining table. Claude reads the warning and moves the table.
  const READ = 1.9
  move(after + READ, 0.9, 'claude', 'dining-table-1', { x: 12.75, y: 11.5 }, 'fixing the walkway')
  const done = after + READ + 0.9
  const HOLD = 3.6
  const FADE = 0.6
  const length = done + HOLD + FADE
  steps.sort((a, b) => a.t - b.t)

  const home = (id: string): Point => {
    const p = scene.parts.get(id)
    const f = p?.footprint
    if (!p || !f) throw new Error(`Nothing called "${id}" was built`)
    return { x: f.cx, y: f.cy, z: p.z1 }
  }
  const FT = 304.8
  /** Where a step's thing is at a time. */
  const pointOf = (s: Step, at: number): Point => {
    const h = home(s.id)
    // Follow where earlier moves have left it, then this one.
    let x = 0
    let y = 0
    for (const m of steps) {
      if (m.kind !== 'move' || m.id !== s.id || m.t > at) continue
      const p = ease((at - m.t) / m.dur)
      x = mix(m.from!.x, m.to!.x, p) - spot(s.id).x
      y = mix(m.from!.y, m.to!.y, p) - spot(s.id).y
    }
    return { x: h.x + x * FT, y: h.y + y * FT, z: h.z }
  }
  const b = scene.bounds
  const REST: Record<Who, Point> = {
    you: { x: b.x - 1300, y: b.y + b.d * 0.3, z: 0 },
    claude: { x: b.x + b.w * 0.62, y: b.y + b.d * 0.45, z: 0 },
  }
  const TRAVEL = 0.5
  const between = (a: Point, c: Point, p: number): Point => ({
    x: mix(a.x, c.x, ease(p)),
    y: mix(a.y, c.y, ease(p)),
    z: mix(a.z, c.z, ease(p)),
  })
  const cursor = (who: Who, at: number) => {
    const mine = steps.filter((s) => s.who === who)
    let last: Step | undefined
    let next: Step | undefined
    for (const s of mine) {
      if (s.t <= at) last = s
      else {
        next = s
        break
      }
    }
    const from = last ? pointOf(last, at) : REST[who]
    const busy = !!last && at < last.t + last.dur
    let where = from
    if (!busy && next) {
      const leave = Math.max(last ? last.t + last.dur : 0, next.t - TRAVEL)
      where = between(from, pointOf(next, next.t), (at - leave) / (next.t - leave))
    } else if (!busy && last && who === 'you') {
      // The person lets go and takes their hand away.
      where = between(from, REST.you, (at - last.t - last.dur - 0.4) / 0.9)
    }
    const near = busy
      ? last
      : next && next.t - at < TRAVEL
        ? next
        : last && at - last.t - last.dur < 0.35
          ? last
          : undefined
    return { at: where, label: near?.label ?? '', busy }
  }

  const frameAt = (at: number): Frame => {
    const absent: string[] = []
    const moved = new Map<string, Spot>()
    const landing = new Map<string, number>()
    let settled = 0
    for (const s of steps) {
      if (s.t + s.dur <= at) settled++
      if (s.kind === 'add') {
        if (s.t > at) absent.push(s.id)
        else if (at < s.t + s.dur) landing.set(s.id, (at - s.t) / s.dur)
      } else if (s.t <= at) {
        const p = ease((at - s.t) / s.dur)
        moved.set(s.id, { x: mix(s.from!.x, s.to!.x, p), y: mix(s.from!.y, s.to!.y, p) })
      }
    }
    const claude = steps.filter((s) => s.who === 'claude')
    const lastClaude = claude[claude.length - 1]
    return {
      typed: Math.max(0, Math.min(PROMPT.length, Math.floor((at - TYPE_AT) / PER_LETTER))),
      sent: at >= START - 0.35,
      absent,
      moved,
      landing,
      settled,
      cursors: { you: cursor('you', at), claude: cursor('claude', at) },
      drawing: at >= START - 0.2 && at < lastClaude.t + lastClaude.dur,
      veil: Math.max(ease((at - (length - FADE)) / FADE), 1 - ease(at / 0.5)),
    }
  }

  const docAt = (frame: Frame): MakeRoomDoc => {
    const doc = cloneDoc(full)
    for (const id of frame.absent) deleteNode(doc, id)
    for (const [id, at] of frame.moved)
      updateNode(doc, id, { x: `${at.x.toFixed(3)}ft`, y: `${at.y.toFixed(3)}ft` })
    return doc
  }

  return { steps, length, finished: length - FADE - 1.4, docAt, frameAt }
}
