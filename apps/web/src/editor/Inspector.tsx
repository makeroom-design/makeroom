import {
  countNodes,
  findNode,
  formatArea,
  formatLength,
  lengthAttr,
  type MakeRoomNode,
  PLACEMENT_SETTINGS,
  type Problem,
  parseLength,
  registryFor,
  type SettingSpec,
} from '@makeroom/engine'
import { CircleCheck, Minus, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { registry } from '../registry'
import { spotOf } from './spot'
import { type EditorStore, useEditor } from './store'
import { colorOf } from './three-parts'
import { viewApi } from './view-api'

const LABELS: Record<string, string> = {
  x: 'Left',
  y: 'Top',
  z: 'Off the floor',
  x1: 'Start',
  x2: 'End',
  rotate: 'Turn',
  offset: 'From start',
  sill: 'Sill height',
}

function titleCase(s: string): string {
  return (LABELS[s] ?? s.replace(/[-_]/g, ' ')).replace(/^\w/, (c) => c.toUpperCase())
}

function LengthInput({
  value,
  units,
  onCommit,
  placeholder,
  compact,
}: {
  value: number | undefined
  units: 'ft' | 'm'
  onCommit: (v: string | null) => void
  placeholder?: string
  compact?: boolean
}) {
  const shown = value === undefined ? '' : formatLength(value, units, compact)
  const [text, setText] = useState(shown)
  const [bad, setBad] = useState(false)
  useEffect(() => setText(shown), [shown])
  const commit = () => {
    const t = text.trim()
    if (t === shown) return
    if (!t) return onCommit(null)
    try {
      const mm = parseLength(t, units)
      setBad(false)
      onCommit(lengthAttr(mm, units))
    } catch {
      setBad(true)
    }
  }
  return (
    <input
      type="text"
      className={bad ? 'bad' : ''}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setText(shown)
          setBad(false)
        }
      }}
    />
  )
}

function TextInput({ value, onCommit }: { value: string; onCommit: (v: string | null) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <input
      type="text"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text.trim() || null)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

function NumberInput({
  value,
  onCommit,
  step = 1,
  min,
  max,
}: {
  value: number
  onCommit: (v: number) => void
  step?: number
  min?: number
  max?: number
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const clamp = (v: number) =>
    Math.min(max ?? Number.POSITIVE_INFINITY, Math.max(min ?? Number.NEGATIVE_INFINITY, v))
  return (
    <div className="stepper">
      <button type="button" aria-label="Less" onClick={() => onCommit(clamp(value - step))}>
        <Minus size={13} />
      </button>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = Number(text)
          if (Number.isFinite(v) && v !== value) onCommit(clamp(v))
          else setText(String(value))
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <button type="button" aria-label="More" onClick={() => onCommit(clamp(value + step))}>
        <Plus size={13} />
      </button>
    </div>
  )
}

function MaterialField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const all = [...registry.materials.values()]
  const current = registry.materials.get(value)
  const family = all.filter((m) => m.finish === (current?.finish ?? 'paint')).slice(0, 10)
  return (
    <>
      <select value={value} onChange={(e) => onCommit(e.target.value)}>
        {!current && <option value={value}>{value}</option>}
        {['wood', 'paint', 'tile', 'stone', 'fabric', 'metal', 'glass', 'plain'].map((f) => {
          const ms = all.filter((m) => m.finish === f)
          if (!ms.length) return null
          return (
            <optgroup key={f} label={f[0].toUpperCase() + f.slice(1)}>
              {ms.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.label}
                </option>
              ))}
            </optgroup>
          )
        })}
      </select>
      {family.length > 1 && (
        <div className="swatches">
          {family.map((m) => (
            <button
              type="button"
              key={m.name}
              title={m.label}
              className={`swatch${m.name === value ? ' on' : ''}`}
              style={{ background: colorOf(m.name) }}
              onClick={() => onCommit(m.name)}
            />
          ))}
        </div>
      )}
    </>
  )
}

function Field({
  spec,
  node,
  value,
  units,
  onCommit,
}: {
  spec: SettingSpec
  node: MakeRoomNode
  value: unknown
  units: 'ft' | 'm'
  onCommit: (v: string | number | boolean | null) => void
}) {
  const lbl = spec.label ?? titleCase(spec.name)
  if (spec.kind === 'material')
    return (
      <div className="field-col">
        <div className="field">
          <label title={spec.help}>{lbl}</label>
          <div className="control">
            <span className="swatch inline" style={{ background: colorOf(String(value)) }} />
          </div>
        </div>
        <MaterialField value={String(value)} onCommit={onCommit} />
      </div>
    )
  let control: React.ReactNode
  if (spec.kind === 'length')
    control = (
      <LengthInput
        value={node.attrs[spec.name] === undefined && !value ? undefined : (value as number)}
        units={units}
        onCommit={onCommit}
        placeholder={
          spec.help?.includes('ceiling') ? 'Ceiling' : spec.help?.startsWith('Leave empty') ? 'Auto' : ''
        }
      />
    )
  else if (spec.name === 'opacity')
    control = (
      <input
        type="range"
        className="slider"
        min={0.1}
        max={1}
        step={0.05}
        defaultValue={Number(value ?? 0.6)}
        onPointerUp={(e) => onCommit(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => onCommit(Number((e.target as HTMLInputElement).value))}
      />
    )
  else if (spec.kind === 'number' || spec.kind === 'angle')
    control = (
      <NumberInput
        value={Number(value ?? 0)}
        step={spec.kind === 'angle' ? 15 : 1}
        min={spec.min}
        max={spec.max}
        onCommit={(v) => onCommit(spec.kind === 'angle' ? ((v % 360) + 360) % 360 : v)}
      />
    )
  else if (spec.kind === 'choice')
    control = (
      <select value={String(value)} onChange={(e) => onCommit(e.target.value)}>
        {spec.options?.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    )
  else if (spec.kind === 'bool')
    control = (
      <button
        type="button"
        className={`toggle${value ? ' on' : ''}`}
        onClick={() => onCommit(!value)}
        aria-label={lbl}
      />
    )
  else control = <TextInput value={String(value ?? '')} onCommit={onCommit} />
  return (
    <div className="field">
      <label title={spec.help}>{lbl}</label>
      <div className="control" style={spec.kind === 'bool' ? { justifyContent: 'flex-end' } : undefined}>
        {control}
      </div>
    </div>
  )
}

/** What's wrong with the design, or with the selected part. Named for what it lists. */
function Problems({ store, problems }: { store: EditorStore; problems: Problem[] }) {
  if (!problems.length)
    return (
      <section className="panel-section">
        <div className="no-problems">
          <CircleCheck size={16} />
          No issues detected
        </div>
      </section>
    )
  return (
    <section className="panel-section problems">
      <h3>
        Issues <span className="count">{problems.length}</span>
      </h3>
      {problems.map((p, i) => (
        <button
          type="button"
          key={i}
          className="problem"
          onClick={() => {
            store.select(p.ids[0])
            // Bring the place into view, with everything the issue involves.
            const spot = store.state.scene && spotOf(store.state.scene, p.ids, p.at)
            if (spot) viewApi.focus?.(spot)
          }}
        >
          <TriangleAlert size={16} className={p.level === 'error' ? 'err' : 'warn'} />
          <span className="problem-text">
            <strong>{p.title ?? p.message}</strong>
            {p.detail && <span>{p.detail}</span>}
          </span>
          <span className="show">Show</span>
        </button>
      ))}
    </section>
  )
}

export function Inspector({ store }: { store: EditorStore }) {
  const doc = useEditor(store, (s) => s.doc)
  const scene = useEditor(store, (s) => s.scene)
  const selected = useEditor(store, (s) => s.selected)
  const many = useEditor(store, (s) => s.many)
  const problems = useEditor(store, (s) => s.problems)
  const name = useEditor(store, (s) => s.name)
  const cut = useEditor(store, (s) => s.cut)
  const roomNames = useEditor(store, (s) => s.roomNames)
  const furniture = useEditor(store, (s) => s.furniture)
  const soft = useEditor(store, (s) => s.soft)
  const walking = useEditor(store, (s) => s.view === 'walk')
  if (!doc || !scene) return null
  const units = scene.units
  const node = selected ? findNode(doc, selected) : undefined
  const part = selected ? scene.parts.get(selected) : undefined
  const t = node ? registryFor(doc, registry).registry.get(node.type) : undefined

  if (many.length)
    return (
      <div className="panel-head">
        <span className="kicker">Selected</span>
        <span className="title static">{many.length} parts</span>
        <p className="muted many-note">
          Drag any of them to move them all. Press Delete to remove them. Shift-click a part to add it or take
          it out.
        </p>
        <div className="part-actions">
          <button
            type="button"
            className="danger"
            onClick={() => {
              const ids = store.manyRoots()
              store.select(null)
              void store.ops(ids.map((id) => ({ op: 'delete', id })))
            }}
          >
            <Trash2 size={13} />
            Delete all
          </button>
          <button type="button" onClick={() => store.select(null)}>
            Deselect
          </button>
        </div>
      </div>
    )

  if (!node || !part) {
    const area = scene.rooms.reduce((a, r) => a + r.area, 0)
    return (
      <>
        <div className="panel-head">
          <span className="kicker">Nothing selected</span>
          <span className="title static">{name}</span>
        </div>
        <section className="panel-section">
          <h3>This design</h3>
          <div className="field">
            <label>Units</label>
            <div className="control">
              <select value={units} onChange={(e) => store.update('design', { units: e.target.value })}>
                <option value="ft">Feet, inches</option>
                <option value="m">Metric</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label>Ceiling</label>
            <div className="control">
              <LengthInput
                value={scene.ceiling}
                units={units}
                onCommit={(v) => store.update('design', { ceiling: v })}
              />
            </div>
          </div>
          <div className="field">
            <label>Wall cut</label>
            <div className="control">
              <select value={cut} onChange={(e) => store.set({ cut: e.target.value as typeof cut })}>
                <option value="clear">See-through</option>
                <option value="front">Front low</option>
                <option value="all">All low</option>
                <option value="none">Full height</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label>Room names</label>
            <button
              type="button"
              className={`toggle${roomNames ? ' on' : ''}`}
              onClick={() => store.set({ roomNames: !roomNames })}
              aria-label="Room names"
            />
          </div>
          <div className="field">
            <label>Furniture</label>
            <button
              type="button"
              className={`toggle${furniture ? ' on' : ''}`}
              onClick={() => store.set({ furniture: !furniture })}
              aria-label="Furniture"
              title={furniture ? 'Hide furniture to see the rooms on their own' : 'Show furniture'}
            />
          </div>
          {walking && (
            <div className="field">
              <label>Soft shadows</label>
              <button
                type="button"
                className={`toggle${soft ? ' on' : ''}`}
                onClick={() => store.set({ soft: !soft })}
                aria-label="Soft shadows"
                title="Darkens corners and the floor under furniture. Turn off if Walk feels slow."
              />
            </div>
          )}
        </section>
        <section className="panel-section">
          <h3>Summary</h3>
          <div className="summary-row">
            <span>Area</span>
            <span>{formatArea(area, units)}</span>
          </div>
          <div className="summary-row">
            <span>Rooms</span>
            <span>{scene.rooms.filter((r) => r.label).length}</span>
          </div>
          <div className="summary-row">
            <span>Parts</span>
            <span>{countNodes(doc)}</span>
          </div>
        </section>
        <Problems store={store} problems={problems} />
      </>
    )
  }

  const commit = (key: string) => (v: string | number | boolean | null) => {
    // Pictures keep their proportions when resized.
    if (part.category === 'reference' && (key === 'width' || key === 'depth') && typeof v === 'string') {
      const other = key === 'width' ? 'depth' : 'width'
      const ratio = parseLength(v, units) / (part.settings[key] as number)
      return store.update(node.id, {
        [key]: v,
        [other]: lengthAttr((part.settings[other] as number) * ratio, units),
      })
    }
    return store.update(node.id, { [key]: v === null ? null : String(v) })
  }
  const placement = t ? PLACEMENT_SETTINGS[t.placement] : []
  const parent = part.parentId ? scene.parts.get(part.parentId) : undefined
  const kicker =
    parent && parent.id !== 'design'
      ? parent.name
      : part.roomId
        ? (scene.parts.get(part.roomId)?.name ?? t?.label)
        : t?.label
  const settings = (t?.settings ?? []).filter((s) => s.kind !== 'material' && s.name !== 'src')
  const isPicture = part.category === 'reference'
  const looks = (t?.settings ?? []).filter((s) => s.kind === 'material')
  const mine = problems.filter((p) => p.ids.includes(node.id))
  const wall = scene.walls.find((w) => w.id === node.id)

  return (
    <>
      <div className="panel-head">
        <span className="kicker">{kicker}</span>
        <input
          className="title"
          key={node.id + (node.attrs.name ?? '')}
          defaultValue={part.name}
          onBlur={(e) => e.target.value.trim() !== part.name && commit('name')(e.target.value.trim() || null)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </div>
      {!t && <p className="muted">Unknown part type “{node.type}”.</p>}
      {(settings.length > 0 || placement.length > 0) && (
        <section className="panel-section">
          <h3>Settings</h3>
          {settings.map((spec) => (
            <Field
              key={spec.name}
              spec={spec}
              node={node}
              value={part.settings[spec.name]}
              units={units}
              onCommit={commit(spec.name)}
            />
          ))}
          {wall && (
            <div className="field">
              <label>Length</label>
              <div className="control">
                <LengthInput
                  value={Math.hypot(wall.x2 - wall.x1, wall.y2 - wall.y1)}
                  units={units}
                  onCommit={(v) => {
                    if (!v) return
                    const len = parseLength(v, units)
                    const a = Math.atan2(wall.y2 - wall.y1, wall.x2 - wall.x1)
                    const local = (mm: number) => lengthAttr(mm, units)
                    const x1 = node.attrs.x1 ? parseLength(node.attrs.x1, units) : 0
                    const y1 = node.attrs.y1 ? parseLength(node.attrs.y1, units) : 0
                    void store.update(node.id, {
                      x2: local(x1 + Math.cos(a) * len),
                      y2: local(y1 + Math.sin(a) * len),
                    })
                  }}
                />
              </div>
            </div>
          )}
          {placement
            .filter((p) => p.name !== 'y' && p.name !== 'y1' && p.name !== 'y2')
            .map((spec) => {
              if (spec.name === 'x' || spec.name === 'x1' || spec.name === 'x2') {
                const yk = spec.name.replace('x', 'y')
                const v = (k: string) => (node.attrs[k] ? parseLength(node.attrs[k], units) : 0)
                return (
                  <div className="field" key={spec.name}>
                    <label>{spec.name === 'x' ? 'Position' : titleCase(spec.name)}</label>
                    <div className="control pair">
                      <LengthInput value={v(spec.name)} units={units} onCommit={commit(spec.name)} compact />
                      <LengthInput value={v(yk)} units={units} onCommit={commit(yk)} compact />
                    </div>
                  </div>
                )
              }
              if (
                spec.name === 'z' &&
                !node.attrs.z &&
                !['furniture', 'decor', 'fixture', 'shape'].includes(part.category)
              )
                return null
              const value =
                spec.kind === 'length'
                  ? node.attrs[spec.name]
                    ? parseLength(node.attrs[spec.name], units)
                    : 0
                  : Number(node.attrs[spec.name] ?? 0)
              return (
                <Field
                  key={spec.name}
                  spec={spec}
                  node={node}
                  value={value}
                  units={units}
                  onCommit={commit(spec.name)}
                />
              )
            })}
        </section>
      )}
      {isPicture && (
        <section className="panel-section">
          <h3>Scale</h3>
          <span className="muted">
            Click two points on the picture you know the real distance between, then type it.
          </span>
          <button
            type="button"
            className="btn"
            onClick={() => store.set({ tool: 'scale', view: 'plan', scaleLine: null })}
          >
            Set scale
          </button>
        </section>
      )}
      {looks.length > 0 && (
        <section className="panel-section">
          <h3>Look</h3>
          {looks.map((spec) => (
            <Field
              key={spec.name}
              spec={spec}
              node={node}
              value={part.settings[spec.name]}
              units={units}
              onCommit={commit(spec.name)}
            />
          ))}
        </section>
      )}
      <Problems store={store} problems={mine} />
    </>
  )
}
