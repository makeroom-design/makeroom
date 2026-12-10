import { registryFor } from '@makeroom/engine'
import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { registry } from '../registry'
import { partIcon } from './part-icon'
import { type EditorStore, useEditor } from './store'

const GROUP_ORDER = [
  'Structure',
  'Living',
  'Dining',
  'Bedroom',
  'Kitchen',
  'Bath',
  'Work',
  'Extras',
  'Anything',
  'Made in this file',
]

export function PartsLibrary({ store }: { store: EditorStore }) {
  const doc = useEditor(store, (s) => s.doc)
  const adding = useEditor(store, (s) => s.adding)
  const [q, setQ] = useState('')
  const types = useMemo(() => {
    const reg = doc ? registryFor(doc, registry).registry : registry
    return [...reg.types.values()].filter((t) => t.type !== 'design' && t.placement !== 'root')
  }, [doc])
  const groups = useMemo(() => {
    const query = q.trim().toLowerCase()
    const m = new Map<string, typeof types>()
    for (const t of types) {
      if (query && !t.label.toLowerCase().includes(query) && !t.type.includes(query)) continue
      if (!m.has(t.group)) m.set(t.group, [])
      m.get(t.group)!.push(t)
    }
    return [...m.entries()].sort((a, b) => {
      const ia = GROUP_ORDER.indexOf(a[0])
      const ib = GROUP_ORDER.indexOf(b[0])
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    })
  }, [types, q])
  return (
    <div>
      <label className="search small">
        <Search size={14} aria-hidden="true" />
        <input placeholder="Search parts" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {groups.map(([group, list]) => (
        <div key={group} className="part-group">
          <h4>{group}</h4>
          <div className="part-grid">
            {list.map((t) => (
              <div
                key={t.type}
                className={`part-tile${adding === t.type ? ' on' : ''}`}
                draggable
                title={t.description ?? t.label}
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-makeroom-part', t.type)
                  e.dataTransfer.effectAllowed = 'copy'
                  store.set({ dragging: t.type })
                }}
                onDragEnd={() => store.set({ dragging: null, dropAt: null })}
                onClick={() =>
                  store.set(
                    adding === t.type ? { adding: null, tool: 'select' } : { adding: t.type, tool: 'add' },
                  )
                }
              >
                <img src={partIcon(t.type, doc)} alt="" draggable={false} />
                <span>{t.label}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
