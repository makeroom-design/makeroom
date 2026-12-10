import { useEffect, useState } from 'react'
import { LOGO_PIECES } from '../Logo'
import { type EditorStore, useEditor } from './store'
import { AGENT_COLORS, DRAWING_MS } from './Who'

/** How long a row takes to fade away once its agent has stopped, in milliseconds. As in the styles. */
const LEAVE_MS = 600
/** How many marks an agent gets, each one step behind the mark on its left. */
const MARKS = [0, 1, 2]

/**
 * Says an agent is drawing: a row of three small marks at the top of the canvas, beside its name. Each
 * mark builds itself piece by piece, the block first and then the room inside it in the agent's color,
 * holds, fades and starts again. Nothing shows when no agent is drawing.
 */
export function AgentMarks({ store }: { store: EditorStore }) {
  const agents = useEditor(store, (s) => s.activity.agents)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 300)
    return () => clearInterval(t)
  }, [])

  // Sorted by name, as the avatars are, so an agent wears the same color in both places.
  const sorted = [...agents].sort((a, b) => a.name.localeCompare(b.name))
  const rows = sorted
    .map((a, i) => ({ ...a, color: AGENT_COLORS[i % AGENT_COLORS.length], idle: now - a.last }))
    .filter((a) => !a.paused && a.idle < DRAWING_MS + LEAVE_MS)
  if (!rows.length) return null
  return (
    <>
      {rows.map((a) => (
        <span
          key={a.name}
          className={`agent-marks${a.idle >= DRAWING_MS ? ' leaving' : ''}`}
          style={{ '--agent': a.color } as React.CSSProperties}
          title={`${a.name} is drawing`}
        >
          <span className="marks" aria-hidden="true">
            {MARKS.map((n) => (
              <svg key={n} className={`mark m${n}`} width="20" height="20" viewBox="60 60 1080 1080">
                <path className="piece p1" d={LOGO_PIECES.side} />
                <path className="piece p2" d={LOGO_PIECES.top} />
                <path className="piece p3" d={LOGO_PIECES.front} />
                <path className="piece p4 room" d={LOGO_PIECES.floor} />
                <path className="piece p5 room" d={LOGO_PIECES.wall} />
              </svg>
            ))}
          </span>
          <span className="agent-marks-name">{a.name}</span>
        </span>
      ))}
    </>
  )
}
