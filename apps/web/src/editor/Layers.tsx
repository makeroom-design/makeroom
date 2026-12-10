import { formatLength, type MakeRoomNode } from '@makeroom/engine'
import { ChevronDown, ChevronRight, Copy, Eye, EyeOff, Lock, LockOpen, Trash2 } from 'lucide-react'
import { registry } from '../registry'
import { duplicateInput } from './editing'
import { type EditorStore, useEditor } from './store'

function label(node: MakeRoomNode): string {
  return node.attrs.name || registry.get(node.type)?.label || node.type
}

export function Layers({ store }: { store: EditorStore }) {
  const doc = useEditor(store, (s) => s.doc)
  const scene = useEditor(store, (s) => s.scene)
  const selected = useEditor(store, (s) => s.selected)
  const many = useEditor(store, (s) => s.many)
  const expanded = useEditor(store, (s) => s.expanded)
  if (!doc || !scene) return null

  if (!doc.root.children.length)
    return (
      <div className="side-empty">
        <strong>Nothing here yet</strong>
        <span className="muted">Rooms and parts show up here as you or your agent add them.</span>
      </div>
    )

  const meta = (n: MakeRoomNode): string => {
    const p = scene.parts.get(n.id)
    if (!p) return ''
    if (n.type === 'wall' || n.type === 'railing') {
      const w = scene.walls.find((w) => w.id === n.id)
      return w ? formatLength(Math.hypot(w.x2 - w.x1, w.y2 - w.y1), scene.units) : ''
    }
    if (n.children.length && registry.get(n.type)?.container) return String(n.children.length)
    if (n.type === 'door' || n.type === 'window' || n.type === 'opening')
      return formatLength(p.settings.width as number, scene.units)
    if (typeof p.settings.seats === 'number') return `${p.settings.seats} seats`
    return ''
  }

  const toggle = (id: string) => {
    const next = new Set(expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    store.set({ expanded: next })
  }

  const row = (n: MakeRoomNode, depth: number): React.ReactNode => {
    const hasKids = n.children.length > 0
    const open = expanded.has(n.id)
    const hidden = n.attrs.hidden === 'true'
    const locked = n.attrs.locked === 'true'
    /** Run one of the row's buttons without also selecting the row. */
    const act = (fn: () => void) => (e: React.MouseEvent) => {
      e.stopPropagation()
      fn()
    }
    return (
      <div key={n.id}>
        <div
          className={`layer${selected === n.id || many.includes(n.id) ? ' on' : ''}${hidden ? ' hidden' : ''}${hasKids ? ' group' : ''}`}
          style={{ paddingLeft: 6 + depth * 18 }}
          onClick={(e) => (e.shiftKey || e.metaKey || e.ctrlKey ? store.toggle(n.id) : store.select(n.id))}
          onDoubleClick={() => hasKids && toggle(n.id)}
        >
          <span
            className="caret"
            onClick={(e) => {
              e.stopPropagation()
              if (hasKids) toggle(n.id)
            }}
          >
            {hasKids && (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}
          </span>
          <span className="name">{label(n)}</span>
          <span className="meta">{meta(n)}</span>
          <span className="layer-actions">
            <button
              type="button"
              title="Duplicate"
              onClick={act(() => {
                const input = duplicateInput(doc, scene, n.id)
                if (input)
                  void store
                    .ops([{ op: 'create', input }])
                    .then((ids) => ids[0]?.[0] && store.select(ids[0][0]))
              })}
            >
              <Copy size={13} />
            </button>
            <button
              type="button"
              className={locked ? 'set' : ''}
              title={locked ? 'Unlock' : 'Lock'}
              onClick={act(() => void store.update(n.id, { locked: locked ? null : 'true' }))}
            >
              {locked ? <Lock size={13} /> : <LockOpen size={13} />}
            </button>
            <button
              type="button"
              className={hidden ? 'set' : ''}
              title={hidden ? 'Show' : 'Hide'}
              onClick={act(() => void store.update(n.id, { hidden: hidden ? null : 'true' }))}
            >
              {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
            <button
              type="button"
              className="danger"
              title="Delete"
              onClick={act(() => {
                if (store.state.selected === n.id) store.select(null)
                void store.ops([{ op: 'delete', id: n.id }])
              })}
            >
              <Trash2 size={13} />
            </button>
          </span>
        </div>
        {hasKids && open && n.children.map((c) => row(c, depth + 1))}
      </div>
    )
  }

  return <div>{doc.root.children.map((n) => row(n, 0))}</div>
}
