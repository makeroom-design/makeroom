import { type ReactNode, useRef, useState } from 'react'
import { middleOf } from './spot'
import type { EditorStore } from './store'
import { pickable } from './View3D'
import { viewApi } from './view-api'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Selecting several parts with Shift, in either view. Shift-click adds a part to the selection or takes
 * it out. Shift-drag draws a box and selects the furniture and other parts whose middle is inside it.
 */
export function Marquee({ store, children }: { store: EditorStore; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Box | null>(null)

  const start = (e: React.PointerEvent) => {
    if (!e.shiftKey || e.button !== 0 || store.state.tool !== 'select' || store.state.view === 'walk') return
    const el = host.current
    if (!el) return
    // The views never see this press: no orbit, no pan, no drag of the part under it.
    e.stopPropagation()
    e.preventDefault()
    const x0 = e.clientX
    const y0 = e.clientY
    let moved = false
    const rect = el.getBoundingClientRect()
    const move = (ev: PointerEvent) => {
      ev.stopPropagation()
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return
      moved = true
      setBox({
        x: Math.min(x0, ev.clientX) - rect.left,
        y: Math.min(y0, ev.clientY) - rect.top,
        w: Math.abs(ev.clientX - x0),
        h: Math.abs(ev.clientY - y0),
      })
    }
    const up = (ev: PointerEvent) => {
      ev.stopPropagation()
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      // The click that follows belongs to this gesture, not to whatever is under the pointer.
      const swallow = (c: MouseEvent) => c.stopPropagation()
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, true), 300)
      setBox(null)
      const scene = store.state.scene
      if (!scene) return
      if (!moved) {
        const id = viewApi.pick?.(x0, y0)
        // Rooms are the floor under everything; Shift-click on one adds nothing.
        if (id && scene.parts.get(id)?.category !== 'room') store.toggle(id)
        return
      }
      const [l, r] = [Math.min(x0, ev.clientX), Math.max(x0, ev.clientX)]
      const [t, b] = [Math.min(y0, ev.clientY), Math.max(y0, ev.clientY)]
      const found: string[] = []
      // The box picks up what stands in the rooms. Walls, doors and windows stay put; Shift-click adds one.
      const fixed = new Set(scene.walls.flatMap((w) => [w.id, ...w.openings.map((o) => o.id)]))
      for (const part of scene.parts.values()) {
        if (part.hidden || part.locked || part.category === 'room' || part.category === 'group') continue
        if (fixed.has(part.id) || part.category === 'structure') continue
        const id = pickable(scene, part.id)
        if (id !== part.id || scene.parts.get(id)?.locked) continue
        const mid = middleOf(scene, id)
        const at = mid && viewApi.screen?.(mid)
        if (at && at[0] >= l && at[0] <= r && at[1] >= t && at[1] <= b) found.push(id)
      }
      const had = store.state.many.length
        ? store.state.many
        : store.state.selected
          ? [store.state.selected]
          : []
      store.selectMany([...had, ...found])
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
  }

  return (
    <div className="marquee-host" ref={host} onPointerDownCapture={start}>
      {children}
      {box && <div className="marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
    </div>
  )
}
