import { formatArea, formatLength, parseLength } from '@makeroom/engine'
import { Minus, Navigation2, Plus, Scan, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { backend } from '../backend'
import { Logo } from '../Logo'
import { go } from '../router'
import { Updates } from '../Updates'
import { AgentMarks } from './AgentMarks'
import { ExportDialog } from './ExportDialog'
import { runExport } from './exports'
import { Inspector } from './Inspector'
import { Layers } from './Layers'
import { Marquee } from './Marquee'
import { PartsLibrary } from './PartsLibrary'
import { PlanView } from './PlanView'
import { canvasToBlob, planCanvas, render3d, renderWalk } from './screenshot'
import { EditorStore, useEditor } from './store'
import { Toolbar, ToolHint, usePlanTool } from './tools'
import { View3D } from './View3D'
import { viewApi } from './view-api'
import { WalkOverlay } from './WalkOverlay'
import { isWalkKey } from './WalkRig'
import { Who } from './Who'
import { compass, shotSpot } from './walk'

export function Editor({ name }: { name: string }) {
  const store = useMemo(() => new EditorStore(name), [name])
  useEffect(() => store.connect(), [store])
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __makeroomStore: EditorStore }).__makeroomStore = store
  }, [store])
  useEffect(() => {
    document.title = `${name} · Make Room`
  }, [name])

  const doc = useEditor(store, (s) => s.doc)
  const error = useEditor(store, (s) => s.error)
  const missing = useEditor(store, (s) => s.missing)
  const view = useEditor(store, (s) => s.view)
  const leftTab = useEditor(store, (s) => s.leftTab)
  const saving = useEditor(store, (s) => s.saving)
  const saveFailed = useEditor(store, (s) => s.saveFailed)
  const connected = useEditor(store, (s) => s.connected)
  const flash = useEditor(store, (s) => s.flash)
  const version = useEditor(store, (s) => s.version)
  const planTool = usePlanTool(store)

  // Opened from Import a plan: go straight to setting the picture's scale.
  useEffect(() => {
    if (!doc || !location.search.includes('trace')) return
    history.replaceState(null, '', location.pathname)
    const picture = doc.root.children.find((n) => n.type === 'image')
    if (picture) store.set({ view: 'plan', tool: 'scale', selected: picture.id, scaleLine: null })
  }, [doc, store])

  useKeyboard(store)
  useThumbnails(store, name, version)
  useServerRequests(store)

  return (
    <div className="editor">
      <header className="topbar">
        <div className="crumbs">
          <button type="button" className="logo-btn" onClick={() => go('/')} aria-label="Home">
            <Logo />
          </button>
          <button type="button" className="crumb" onClick={() => go('/')}>
            Home
          </button>
          <span className="sep">/</span>
          <span className="crumb-file">{name}.makeroom</span>
          <span
            className={`save-state${saveFailed ? ' failed' : ''}`}
            title={saveFailed ? `The last change is not in the file yet: ${saveFailed}` : undefined}
          >
            {!connected ? 'Offline' : saveFailed ? 'Not saved' : saving ? 'Saving…' : doc ? 'Saved' : ''}
          </span>
        </div>
        <div className="view-switch">
          <button
            type="button"
            className={view === '3d' ? 'on' : ''}
            onClick={() => store.set({ view: '3d' })}
          >
            3D
          </button>
          <button
            type="button"
            className={view === 'plan' ? 'on' : ''}
            onClick={() => store.set({ view: 'plan' })}
          >
            Plan
          </button>
          <button
            type="button"
            className={view === 'walk' ? 'on' : ''}
            onClick={() => store.set({ view: 'walk', tool: 'select', adding: null })}
            disabled={!doc?.root.children.length}
          >
            Walk
          </button>
        </div>
        <div className="topbar-right">
          <Updates />
          <Who store={store} />
          <button
            type="button"
            className="btn primary sm"
            onClick={() => store.set({ exportOpen: true })}
            disabled={!doc?.root.children.length}
          >
            <Upload size={14} />
            Export
          </button>
        </div>
      </header>
      <div className="editor-body">
        <aside className="side">
          <div className="side-tabs">
            <button
              type="button"
              className={leftTab === 'layers' ? 'on' : ''}
              onClick={() => store.set({ leftTab: 'layers' })}
            >
              Layers
            </button>
            <button
              type="button"
              className={leftTab === 'parts' ? 'on' : ''}
              onClick={() => store.set({ leftTab: 'parts' })}
            >
              Parts
            </button>
          </div>
          <div className="side-scroll">
            {leftTab === 'layers' ? <Layers store={store} /> : <PartsLibrary store={store} />}
          </div>
        </aside>
        <main className={`viewport${view === 'walk' ? ' walking' : ''}`}>
          {error && (
            <div className="overlay notice">
              <strong>This file has a markup error</strong>
              <code>{error}</code>
              <span className="muted">
                Fix {name}.makeroom in any editor and Make Room picks it up. Nothing is lost: the file in your
                folder is untouched.
              </span>
            </div>
          )}
          {doc && (
            <>
              <Marquee store={store}>
                <div className="layer-3d" style={{ visibility: view === 'plan' ? 'hidden' : 'visible' }}>
                  <View3D store={store} />
                </div>
                {view === 'plan' && (
                  <div className="layer-plan">
                    <PlanView store={store} tool={planTool} />
                  </div>
                )}
              </Marquee>
              <Overlays store={store} />
            </>
          )}
          {!doc && !missing && <div className="overlay start">Opening…</div>}
          {missing && (
            <div className="overlay notice">
              <strong>Can’t open {name}</strong>
              <span className="muted">{missing}</span>
              <button type="button" className="btn sm primary" onClick={() => go('/')}>
                Back to Home
              </button>
            </div>
          )}
          {flash && <div className="overlay toast">{flash}</div>}
        </main>
        <ExportDialog store={store} />
        <aside className="side right">
          <div className="side-scroll">
            <Inspector store={store} />
          </div>
        </aside>
      </div>
    </div>
  )
}

function Overlays({ store }: { store: EditorStore }) {
  const scene = useEditor(store, (s) => s.scene)
  const problems = useEditor(store, (s) => s.problems)
  const doc = useEditor(store, (s) => s.doc)
  const view = useEditor(store, (s) => s.view)
  const tool = useEditor(store, (s) => s.tool)
  const [az, setAz] = useState(0)
  const [level, setLevel] = useState(100)
  const raf = useRef(0)
  useEffect(() => {
    const tick = () => {
      setAz(viewApi.azimuth?.() ?? 0)
      setLevel(Math.round((viewApi.level?.() ?? 1) * 100))
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [])
  if (!scene || !doc) return null
  const area = scene.rooms.reduce((a, r) => a + r.area, 0)
  const warnings = problems.length
  const empty = !doc.root.children.length && !store.state.error
  return (
    <>
      <div className="overlay status-row">
        <AgentMarks store={store} />
        {area > 0 && <span>{formatArea(area, scene.units)}</span>}
        <span>{scene.units === 'ft' ? 'Feet and inches' : 'Metric'}</span>
        {warnings > 0 && (
          <button type="button" className="warn-badge" onClick={() => store.select(null)}>
            <span className="dot" />
            {warnings} {warnings === 1 ? 'issue' : 'issues'} in this design
          </button>
        )}
      </div>
      {empty && tool === 'select' && (
        <div className="overlay start">
          <div style={{ textAlign: 'center' }}>
            <h2>Start your design</h2>
            <p className="muted lead">Three ways in. Mix them as you like.</p>
          </div>
          <div className="start-cards">
            <button type="button" onClick={() => store.set({ view: 'plan', tool: 'wall' })}>
              <strong>Draw a wall</strong>
              <span>Press W and click in the plan.</span>
            </button>
            <button type="button" onClick={() => store.set({ leftTab: 'parts' })}>
              <strong>Add a part</strong>
              <span>Drag one in from Parts.</span>
            </button>
            <div className="dark">
              <strong>Ask your agent</strong>
              <span>“Draw my flat in {store.state.name}.”</span>
            </div>
          </div>
        </div>
      )}
      {view === 'walk' && <WalkOverlay store={store} />}
      {view !== 'walk' && <ToolHint store={store} />}
      {/* The toolbar sits in the middle and the view controls on the right. On a narrow window the
          toolbar gives way to the left, so the two never overlap. */}
      <div className="overlay bottom-bar" hidden={view === 'walk'}>
        <Toolbar store={store} />
        <div className="viewbar">
          <button
            type="button"
            className="compass"
            data-tip={view === '3d' ? 'Face north' : 'North is up'}
            onClick={() => viewApi.north?.()}
          >
            <Navigation2
              size={15}
              fill="#C9862F"
              color="#C9862F"
              style={{ transform: `rotate(${view === '3d' ? (az * 180) / Math.PI : 0}deg)` }}
              aria-hidden="true"
            />
            N
          </button>
          <span className="divider" />
          <button
            type="button"
            data-tip="Zoom out"
            aria-label="Zoom out"
            onClick={() => viewApi.zoom?.(1 / 1.25)}
          >
            <Minus size={15} />
          </button>
          <span className="level">{level}%</span>
          <button type="button" data-tip="Zoom in" aria-label="Zoom in" onClick={() => viewApi.zoom?.(1.25)}>
            <Plus size={15} />
          </button>
          <span className="divider" />
          <button
            type="button"
            className="fit"
            data-tip="Fit the whole design  F"
            onClick={() => viewApi.fit?.()}
          >
            <Scan size={15} />
            Fit
          </button>
        </div>
      </div>
    </>
  )
}

function useKeyboard(store: EditorStore) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      const undoKey = mod && (key === 'z' || key === 'y')
      const field = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable
      const typed = field && !['checkbox', 'radio', 'range', 'button'].includes((el as HTMLInputElement).type)
      if (typed && undoKey) {
        // In a box with text, undo first takes back what was typed there. When there is nothing typed
        // to take back, it undoes the last change to the design, like everywhere else in the editor.
        const box = el as HTMLInputElement
        // Something typed and not yet entered: the key is about that text, never about the design.
        if (box.value !== atFocus.get(box)) return
        const before = box.value
        const redo = key === 'y' || e.shiftKey
        setTimeout(() => {
          if (box.value !== before) return
          box.blur()
          if (redo) store.redo()
          else store.undo()
        }, 0)
        return
      }
      // A menu or a switch that still has the focus after it was used is no reason to ignore undo.
      if (typed || (el.tagName === 'SELECT' && !undoKey)) return
      // While walking, these keys move the walker and pick no tool.
      if (!mod && store.state.view === 'walk' && isWalkKey(key)) return
      if (mod && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) store.redo()
        else store.undo()
        return
      }
      if (mod && key === 'y') {
        e.preventDefault()
        store.redo()
        return
      }
      if (mod && key === 'a') {
        // Select every part, not the text in the window.
        e.preventDefault()
        store.selectAll()
        return
      }
      if (mod) return
      const sel = store.state.selected
      if ((key === 'backspace' || key === 'delete') && store.state.many.length) {
        e.preventDefault()
        const ids = store.manyRoots()
        store.select(null)
        void store.ops(ids.map((id) => ({ op: 'delete', id })))
      } else if ((key === 'backspace' || key === 'delete') && sel) {
        e.preventDefault()
        store.select(null)
        void store.ops([{ op: 'delete', id: sel }])
      } else if (key === 'escape') {
        if (store.state.tool !== 'select') store.set({ tool: 'select', adding: null })
        else store.select(null)
      } else if (key === 'v') store.set({ tool: 'select' })
      else if (key === 'w') store.set({ tool: 'wall', view: 'plan' })
      else if (key === 'd') store.set({ tool: 'door', view: 'plan' })
      else if (key === 'n') store.set({ tool: 'window', view: 'plan' })
      else if (key === 'm') store.set({ tool: 'measure', view: 'plan' })
      else if (key === 'p') store.set({ leftTab: 'parts' })
      else if (key === '1') store.set({ view: '3d' })
      else if (key === '2') store.set({ view: 'plan' })
      else if (key === '3' && store.state.doc?.root.children.length)
        store.set({ view: 'walk', tool: 'select', adding: null })
      else if (key === 'f') viewApi.fit?.()
      else if (key === 'r' && sel) {
        const part = store.state.scene?.parts.get(sel)
        if (part && !['room', 'structure'].includes(part.category)) {
          const cur = Number(findAttr(store, sel, 'rotate') ?? 0)
          void store.update(sel, { rotate: String((cur + (e.shiftKey ? 270 : 90)) % 360) })
        }
      }
    }
    // What each text box held when the person clicked into it, to tell typing from just being there.
    const atFocus = new WeakMap<HTMLInputElement, string>()
    const focused = (e: FocusEvent) => {
      const box = e.target as HTMLInputElement
      if (typeof box.value === 'string') atFocus.set(box, box.value)
    }
    window.addEventListener('focusin', focused)
    window.addEventListener('keydown', on)
    return () => {
      window.removeEventListener('keydown', on)
      window.removeEventListener('focusin', focused)
    }
  }, [store])
}

function findAttr(store: EditorStore, id: string, key: string): string | undefined {
  const walk = (n: NonNullable<EditorStore['state']['doc']>['root']): string | undefined => {
    if (n.id === id) return n.attrs[key]
    for (const c of n.children) {
      const r = walk(c)
      if (r !== undefined) return r
    }
    return undefined
  }
  return store.state.doc ? walk(store.state.doc.root) : undefined
}

/** Keep the Home thumbnail fresh: a quiet 3D picture a moment after changes stop. */
function useThumbnails(store: EditorStore, name: string, version: number) {
  useEffect(() => {
    if (!version) return
    const t = setTimeout(async () => {
      const scene = store.state.scene
      if (!scene?.solids.length) return
      try {
        const canvas = await render3d(scene, 640, 480, {
          angle: 'iso',
          cut: store.state.cut,
          roomNames: false,
        })
        await api.saveThumb(name, await canvasToBlob(canvas))
      } catch {}
    }, 1800)
    return () => clearTimeout(t)
  }, [store, name, version])
}

/** The core asks the open window for screenshots and exports on behalf of agents. */
function useServerRequests(store: EditorStore) {
  useEffect(() => {
    backend().responder = async (msg) => {
      if (msg.t === 'screenshot') {
        const scene = store.state.scene
        if (!scene) throw new Error('The design is still loading')
        const width = Math.min(Math.max(Number(msg.width) || 1200, 200), 2400)
        const height = Math.min(Math.max(Number(msg.height) || 800, 200), 2400)
        if (msg.view === 'walk') {
          // From inside: work out where to stand and which way to look, and say so with the picture.
          const length = (v: unknown) =>
            v === undefined || v === '' ? undefined : parseLength(v as string | number, scene.units)
          const at = shotSpot(scene, {
            room: msg.room,
            x: length(msg.x),
            y: length(msg.y),
            toward: msg.toward,
            eye: length(msg.eye),
          })
          const shot = await renderWalk(scene, width, height, at)
          return {
            image: shot.toDataURL('image/png'),
            standing: {
              room: at.room ?? 'Outside the rooms',
              x: formatLength(at.x, scene.units),
              y: formatLength(at.y, scene.units),
              looking: compass(at.yaw),
              eye: formatLength(at.eye, scene.units),
            },
          }
        }
        const canvas =
          msg.view === 'plan'
            ? await planCanvas(scene, store.state.problems, width, height, { roomNames: true })
            : await render3d(scene, width, height, {
                angle: msg.angle ?? 'iso',
                cut: store.state.cut,
                roomNames: true,
              })
        return canvas.toDataURL('image/png')
      }
      if (msg.t === 'export') {
        const { scene, doc, problems, cut } = store.state
        if (!scene || !doc) throw new Error('The design is still loading')
        return runExport(msg.format, {
          name: store.state.name,
          scene,
          doc,
          problems,
          cut,
          templateName: msg.templateName,
        })
      }
      if (msg.t === 'select') {
        store.select(msg.id ?? null)
        return true
      }
      throw new Error(`Unknown request ${msg.t}`)
    }
    return () => {
      backend().responder = undefined
    }
  }, [store])
}
