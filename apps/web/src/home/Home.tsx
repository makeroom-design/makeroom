import { Check, Copy, Ellipsis, FolderOpen, ImageUp, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type FileInfo, type Info } from '../api'
import { backend, type TemplateInfo } from '../backend'
import { Dropdown } from '../Dropdown'
import { Logo } from '../Logo'
import { designPath, go } from '../router'
import { sync } from '../sync'
import { Updates } from '../Updates'
import { AgentMenu, useAgents } from './ConnectAgent'
import { importFile } from './importFile'
import { Welcome, welcomed } from './Welcome'

function ago(ms: number): string {
  const s = (Date.now() - ms) / 1000
  if (s < 60) return 'Edited just now'
  if (s < 3600) return `Edited ${Math.floor(s / 60)} min ago`
  if (s < 86400) return `Edited ${Math.floor(s / 3600)} h ago`
  const d = Math.floor(s / 86400)
  if (d === 1) return 'Edited yesterday'
  if (d < 7) return `Edited ${d} days ago`
  if (d < 14) return 'Edited last week'
  return `Edited ${new Date(ms).toLocaleDateString()}`
}

type Sort = 'recent' | 'name'

// Things to say to an agent. In the app it draws over MCP; with a picked folder it edits the files.
const ASKS = [
  'Draw a 1 bedroom flat of about 600 sq ft in Make Room',
  'Draw a 10 × 12 ft home office in Make Room',
]
const FOLDER_ASKS = [
  'Read MAKEROOM.md, then draw a 1 bedroom flat of about 600 sq ft in a new .makeroom file',
  'Read MAKEROOM.md, then draw a 10 × 12 ft home office in a new .makeroom file',
]

function CopyChip({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="ask"
      title="Copy, then paste it to your agent"
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? 'Copied. Paste it to your agent.' : text}
    </button>
  )
}

/** The kinds of starting point, in the order Home offers them. */
const KINDS = [
  { id: 'all', label: 'All' },
  { id: 'homes', label: 'Homes' },
  { id: 'rooms', label: 'Single rooms' },
  { id: 'work', label: 'Places of work' },
  { id: 'things', label: 'Things from shapes' },
  { id: 'mine', label: 'Yours' },
]

export function Home() {
  const [files, setFiles] = useState<FileInfo[] | null>(null)
  const [info, setInfo] = useState<Info | null>(null)
  const [templates, setTemplates] = useState<TemplateInfo[]>([])
  /** Which kind of template the top row shows. */
  const [kind, setKind] = useState('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [menu, setMenu] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** The design just moved to the trash, while there is still time to take that back. */
  const [trashed, setTrashed] = useState<string | null>(null)
  useEffect(() => {
    if (!trashed) return
    const t = setTimeout(() => setTrashed(null), 10_000)
    return () => clearTimeout(t)
  }, [trashed])
  const [greet, setGreet] = useState(() => !welcomed())

  const refresh = useCallback(() => {
    api
      .files()
      .then(setFiles)
      .catch((e) => setError(e.message))
    api
      .info()
      .then(setInfo)
      .catch(() => {})
  }, [])

  useEffect(() => {
    document.title = 'Make Room'
    refresh()
    api
      .templates()
      .then(setTemplates)
      .catch(() => {})
    sync.open(null)
    const off = sync.on((m) => {
      if (m.t === 'files') setFiles(m.files)
      if (m.t === 'connection' && m.connected) refresh()
      if (m.t === 'folder-error') setError(`Make Room can't read the folder: ${m.message}`)
    })
    const timer = setInterval(
      () =>
        api
          .info()
          .then(setInfo)
          .catch(() => {}),
      5000,
    )
    return () => {
      off()
      clearInterval(timer)
    }
  }, [refresh])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menu])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (files ?? []).filter((f) => !q || f.name.toLowerCase().includes(q))
    return sort === 'name' ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list
  }, [files, query, sort])

  const act = async (fn: () => Promise<unknown>) => {
    setError(null)
    try {
      await fn()
      refresh()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const create = (template?: string, name?: string) =>
    act(async () => {
      const res = await api.create(name ?? 'Untitled', template)
      go(designPath(res.name))
    })

  const agents = info?.agents ?? []
  const [setup, setSetup] = useAgents(info)
  const desktop = typeof window !== 'undefined' && 'makeroomDesktop' in window

  return (
    <div className="home">
      <header className="home-bar">
        <div className="brand">
          <Logo />
          <span>Make Room</span>
        </div>
        <div className="home-bar-right">
          <Updates />
          <AgentMenu info={info} agents={setup} setAgents={setSetup} />
        </div>
      </header>

      <main className="home-main">
        <div className="begin-head">
          <h1>Start a new design</h1>
          <div className="kinds" role="tablist" aria-label="Kind of template">
            {KINDS.filter((k) => k.id === 'all' || templates.some((t) => t.group === k.id)).map((k) => (
              <button
                type="button"
                role="tab"
                key={k.id}
                aria-selected={kind === k.id}
                className={kind === k.id ? 'on' : ''}
                onClick={() => setKind(k.id)}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
        <div className="begins">
          {templates
            .filter((t) => t.id === 'blank')
            .map((t) => (
              <button type="button" key={t.id} className="begin" onClick={() => create(t.id, 'Untitled')}>
                <span className="begin-pic dashed">
                  <Plus size={22} strokeWidth={1.6} />
                </span>
                <span className="begin-name">{t.label}</span>
                <span className="begin-note">{t.note}</span>
              </button>
            ))}
          <label className="begin">
            <span className="begin-pic dashed">
              <ImageUp size={22} strokeWidth={1.6} />
            </span>
            <span className="begin-name">From a floor plan</span>
            <span className="begin-note">Trace a picture of a plan</span>
            <input
              type="file"
              accept="image/*,.makeroom,.html"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void act(() => importFile(f))
              }}
            />
          </label>
          {templates
            .filter((t) => t.id !== 'blank' && (kind === 'all' || t.group === kind))
            .map((t) => (
              <button type="button" key={t.id} className="begin" onClick={() => create(t.id, t.label)}>
                <span className="begin-pic">
                  {t.thumb ? <img src={t.thumb} alt="" draggable={false} /> : <EmptyThumb />}
                </span>
                <span className="begin-name">{t.label}</span>
                <span className="begin-note">{t.note}</span>
              </button>
            ))}
        </div>
        {info && info.kind !== 'browser' && (
          <div className="asks">
            <span className="muted">Or ask your agent:</span>
            {(info.kind === 'app' ? ASKS : FOLDER_ASKS).map((text) => (
              <CopyChip key={text} text={text} />
            ))}
          </div>
        )}

        <div className="home-head">
          <h2>Your designs{files && files.length > 0 && <span className="count">{files.length}</span>}</h2>
          <div className="home-actions">
            <label className="search">
              <Search size={14} aria-hidden="true" />
              <input placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <select
              className="sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              aria-label="Sort designs"
            >
              <option value="recent">Recent</option>
              <option value="name">Name</option>
            </select>
          </div>
        </div>

        {trashed && (
          <div className="undo-bar" role="status">
            <span>Moved “{trashed}” to the trash.</span>
            {backend().restore && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  const name = trashed
                  setTrashed(null)
                  void act(() => backend().restore!(name))
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="error-line">
            {error}
            {desktop && /designs folder|allowed to change/.test(error)
              ? ' To keep designs somewhere else, choose File > Change Designs Folder.'
              : ''}
          </p>
        )}

        <section className="file-grid">
          {files === null && <p className="muted">Loading…</p>}
          {files?.length === 0 && (
            <div className="empty-home">
              <p className="empty-title">No designs yet</p>
              <p className="muted">
                Pick a starting point above, or ask your agent to draw one in Make Room.
              </p>
            </div>
          )}
          {files && files.length > 0 && shown.length === 0 && (
            <p className="muted">No design is named “{query.trim()}”.</p>
          )}
          {shown.map((f) => {
            const live = agents.find((a) => Date.now() - a.last < 15000 && (a as any).file === f.name)
            return (
              <div key={f.name} className={`file-card${live ? ' live' : ''}`}>
                <a
                  className="thumb"
                  href={designPath(f.name)}
                  onClick={(e) => {
                    e.preventDefault()
                    go(designPath(f.name))
                  }}
                >
                  <Thumb file={f} />
                </a>
                <div className="file-meta">
                  <div className="file-text">
                    {renaming === f.name ? (
                      <RenameInput
                        name={f.name}
                        onDone={(to) => {
                          setRenaming(null)
                          if (to && to !== f.name) void act(() => api.rename(f.name, to))
                        }}
                      />
                    ) : (
                      <span className="file-name" onDoubleClick={() => setRenaming(f.name)}>
                        {f.name}
                      </span>
                    )}
                    <span className={live ? 'file-sub live' : 'file-sub'}>
                      {live ? `${live.name} is drawing now` : ago(f.updatedAt)}
                    </span>
                  </div>
                  <div className="menu-wrap">
                    <button
                      type="button"
                      className="icon-btn dots"
                      aria-label={`More for ${f.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setMenu(menu === f.name ? null : f.name)
                      }}
                    >
                      <Ellipsis size={16} />
                    </button>
                    {menu === f.name && (
                      <Dropdown className="menu" onClick={(e) => e.stopPropagation()}>
                        <button type="button" onClick={() => (setMenu(null), setRenaming(f.name))}>
                          <Pencil size={14} />
                          Rename
                        </button>
                        <button
                          type="button"
                          onClick={() => (setMenu(null), void act(() => api.duplicate(f.name)))}
                        >
                          <Copy size={14} />
                          Duplicate
                        </button>
                        {backend().reveal && (
                          <button
                            type="button"
                            onClick={() => (
                              setMenu(null), void act(() => backend().reveal!({ design: f.name }))
                            )}
                          >
                            <FolderOpen size={14} />
                            Show in folder
                          </button>
                        )}
                        <button
                          type="button"
                          className="danger"
                          onClick={() => (
                            setMenu(null),
                            void act(async () => {
                              await api.trash(f.name)
                              setTrashed(f.name)
                            })
                          )}
                        >
                          <Trash2 size={14} />
                          Move to trash
                        </button>
                      </Dropdown>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </section>
      </main>
      {greet && desktop && info?.kind === 'app' && (
        <Welcome info={info} agents={setup} setAgents={setSetup} onDone={() => setGreet(false)} />
      )}
    </div>
  )
}

function RenameInput({ name, onDone }: { name: string; onDone: (to: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.select(), [])
  return (
    <input
      ref={ref}
      className="rename"
      defaultValue={name}
      onBlur={(e) => onDone(e.target.value.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone((e.target as HTMLInputElement).value.trim())
        if (e.key === 'Escape') onDone(null)
      }}
    />
  )
}

function EmptyThumb() {
  return (
    <svg width="120" height="80" viewBox="0 0 120 80" aria-hidden="true">
      <polygon points="60,10 110,36 60,62 10,36" fill="none" stroke="#D6D1C5" strokeWidth="1.5" />
    </svg>
  )
}

/** A design's picture. It's a file in the folder, so the page asks for a URL each time the design changes. */
function Thumb({ file }: { file: FileInfo }) {
  const [url, setUrl] = useState<string | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: thumbAt is what says the picture is new
  useEffect(() => {
    let live = true
    if (file.hasThumb) void api.thumb(file).then((u) => live && setUrl(u))
    else setUrl(null)
    return () => {
      live = false
    }
  }, [file.name, file.hasThumb, file.thumbAt])
  return url ? <img src={url} alt="" draggable={false} /> : <EmptyThumb />
}
