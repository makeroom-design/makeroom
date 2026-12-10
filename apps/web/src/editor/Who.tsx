import { User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Dropdown } from '../Dropdown'
import { type EditorStore, useEditor } from './store'

/** An agent counts as drawing if it changed the design this recently. */
export const DRAWING_MS = 15_000
/** Each agent on a design gets the next color, so two can be told apart. */
export const AGENT_COLORS = ['#2F7F73', '#C2683F', '#3D4F7A']

/** The avatar every agent wears. People are a circle with a person; agents are this, in a rounded square. */
export function AgentIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1200 1200" fill="currentColor" aria-hidden="true">
      <path d="m1167.6 582c-2.3906-75.609-45.609-145.22-112.78-182.39-43.219-105.61-146.39-181.22-267.61-181.22h-379.22c-121.22 0-224.39 74.391-267.61 181.22-67.219 37.219-110.39 106.78-112.78 182.39-2.3906 76.781 37.219 148.78 102 189.61 33.609 122.39 145.18 211.18 278.39 211.18h379.22c76.781 0 150-30 204-84 36-36 61.219-79.219 74.391-127.22 64.781-40.781 104.39-112.78 102-189.56zm-153.61 112.78c0 60-24 117.61-66 160.78-43.219 43.219-99.609 66-160.78 66l-189.61 0.046875h-189.61c-124.78 0-226.78-102-226.78-226.78v-188.44c0-124.78 102-226.78 226.78-226.78h379.22c124.78 0 226.78 102 226.78 226.78z" />
      <path d="m633.61 776.39c-15.609 3.6094-24 2.3906-36 2.3906s-20.391 0-36-2.3906c-24-4.7812-33.609-13.219-38.391-9.6094-6 6 4.7812 36 28.781 52.781 16.781 12 34.781 13.219 45.609 13.219 10.781 0 27.609 0 45.609-13.219 22.781-15.609 34.781-46.781 28.781-52.781-4.7812-3.5625-14.391 4.8281-38.391 9.6094z" />
      <path d="m726 415.22h-256.78c-116.39 0-176.39 54-176.39 121.22v56.391c0 67.219 54 121.22 152.39 121.22h304.78c98.391 0 152.39-54 152.39-121.22v-56.391c0-66.047-60-121.22-176.39-121.22zm-270 204c-30 0-54-24-54-54s24-54 54-54 54 24 54 54-24 54-54 54zm283.22 0c-30 0-54-24-54-54s24-54 54-54 54 24 54 54-24 54-54 54z" />
    </svg>
  )
}

function since(ms: number): string {
  const s = Math.max(0, ms) / 1000
  if (s < 60) return 'Active just now'
  return `Active ${Math.floor(s / 60)} min ago`
}

/**
 * Who is on this design: you, and each agent that has touched it lately. Two avatars side by side say
 * two of you are here. Click an agent to see what it's doing and to stop or undo it.
 */
export function Who({ store }: { store: EditorStore }) {
  const activity = useEditor(store, (s) => s.activity)
  const [now, setNow] = useState(Date.now())
  const [open, setOpen] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])

  // Sorted by name, so an agent keeps its place and color while it's here.
  const agents = [...activity.agents].sort((a, b) => a.name.localeCompare(b.name))
  const shown = agents.find((a) => a.name === open)
  const drawing = (a: { last: number; paused?: boolean }) => now - a.last < DRAWING_MS && !a.paused
  const last = shown && activity.entries.find((e) => e.who === shown.name)

  return (
    <div className="who" ref={root}>
      <span className="who-avatar person" data-name="You">
        <User size={16} fill="currentColor" strokeWidth={0} />
      </span>
      {agents.map((a, i) => (
        <button
          type="button"
          key={a.name}
          className="who-avatar agent"
          data-name={open === a.name ? undefined : a.name}
          style={{ background: AGENT_COLORS[i % AGENT_COLORS.length] }}
          aria-label={a.name}
          onClick={() => setOpen(open === a.name ? null : a.name)}
        >
          <AgentIcon />
        </button>
      ))}
      {shown && (
        <Dropdown className="who-card">
          <div className="who-card-head">
            <span
              className="who-avatar agent static"
              style={{ background: AGENT_COLORS[agents.indexOf(shown) % AGENT_COLORS.length] }}
            >
              <AgentIcon />
            </span>
            <div>
              <strong>{shown.name}</strong>
              <span className={drawing(shown) ? 'now' : 'muted'}>
                {shown.paused ? 'Stopped' : drawing(shown) ? 'Drawing now' : since(now - shown.last)}
              </span>
            </div>
          </div>
          {last && <p className="muted">{last.text}</p>}
          <div className="part-actions">
            <button type="button" onClick={() => store.pause(!shown.paused, shown.name)}>
              {shown.paused ? 'Resume' : 'Stop'}
            </button>
            {shown.canUndo && (
              <button type="button" onClick={() => store.undoRun(shown.name)}>
                {shown.undoAlso
                  ? `Undo all, and ${shown.undoAlso} later change${shown.undoAlso === 1 ? '' : 's'} by others`
                  : 'Undo all'}
              </button>
            )}
          </div>
        </Dropdown>
      )}
    </div>
  )
}
