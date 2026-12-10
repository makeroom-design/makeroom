import { type HTMLAttributes, useLayoutEffect, useRef } from 'react'

/** How close to the edge of the window a dropdown may come. */
const MARGIN = 8

/**
 * Put a dropdown where there is room for it. It opens below its button by default; near the bottom of
 * the window it opens above instead, and near a side it slides back in. If it is taller than the room
 * either way, it takes the roomier side and scrolls.
 */
function place(el: HTMLElement): void {
  // Start from where the styles put it, so a second look (after a resize) doesn't build on the first.
  for (const k of ['top', 'bottom', 'transform', 'maxHeight', 'overflowY'] as const) el.style[k] = ''
  const anchor = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect()
  let box = el.getBoundingClientRect()
  const high = window.innerHeight
  const wide = window.innerWidth
  if (anchor && box.bottom > high - MARGIN) {
    const above = anchor.top - MARGIN
    const below = high - anchor.bottom - MARGIN
    if (box.height <= above || above > below) {
      // The same gap from the button, on its other side.
      el.style.bottom = getComputedStyle(el).top
      el.style.top = 'auto'
    }
    const room = Math.max(above, below)
    if (box.height > room) {
      el.style.maxHeight = `${Math.max(120, room - 12)}px`
      el.style.overflowY = 'auto'
    }
    box = el.getBoundingClientRect()
  }
  const shift =
    box.left < MARGIN ? MARGIN - box.left : box.right > wide - MARGIN ? wide - MARGIN - box.right : 0
  if (shift) el.style.transform = `translateX(${Math.round(shift)}px)`
}

/** A menu or card that opens from a button and keeps itself inside the window. */
export function Dropdown({ children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => place(el)
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  return (
    <div ref={ref} {...rest}>
      {children}
    </div>
  )
}
