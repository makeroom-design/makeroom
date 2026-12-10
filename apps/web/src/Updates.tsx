import { Download, RotateCw, Sparkles, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Dropdown } from './Dropdown'

/** What the desktop app says about updates. The same shapes as the shell's UpdateState. */
export type UpdateState =
  | { s: 'idle'; current: string }
  | { s: 'checking'; current: string }
  | { s: 'latest'; current: string }
  | { s: 'unreachable'; current: string; reason: string }
  | { s: 'available'; current: string; version: string; bytes?: number; notes: string[]; page?: string }
  | { s: 'downloading'; current: string; version: string; done: number; total: number; page?: string }
  | { s: 'ready'; current: string; version: string }
  | { s: 'failed'; current: string; version: string; reason: string; page?: string }
  | { s: 'updated'; current: string; from: string; notes: string[]; page?: string }

interface UpdatesApi {
  get(): Promise<UpdateState | null>
  act(name: 'download' | 'cancel' | 'restart' | 'skip' | 'done' | 'check'): void
  onState(fn: (s: UpdateState) => void): () => void
  onOpen(fn: () => void): () => void
}

const api = (): UpdatesApi | undefined =>
  (window as unknown as { makeroomDesktop?: { updates?: UpdatesApi } }).makeroomDesktop?.updates

const mb = (bytes: number) => Math.max(1, Math.round(bytes / 1e6))
const percent = (s: { done: number; total: number }) =>
  s.total ? Math.min(100, Math.round((s.done / s.total) * 100)) : 0

/** A ring that fills as the download goes. */
function Ring({ part }: { part: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" strokeWidth="3" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" opacity="0.22" />
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="var(--accent)"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray={`${Math.max(part, 2)} 100`}
        transform="rotate(-90 12 12)"
      />
    </svg>
  )
}

/**
 * The update pill in the top bar and the card under it. The pill appears when a newer Make Room is out,
 * and once more after it is installed, to say what changed. Nothing downloads and nothing installs until
 * the person clicks. In a browser, or in a copy of the app
 * with nowhere to look for updates, this draws nothing.
 */
export function Updates() {
  const [state, setState] = useState<UpdateState | null>(null)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const updates = api()
    if (!updates) return
    void updates
      .get()
      .then((s) => {
        if (!s) return
        setState(s)
        // News about the version that just arrived opens by itself, once.
        if (s.s === 'updated') setOpen(true)
      })
      .catch(() => {})
    const offState = updates.onState((s) => {
      setState(s)
      if (s.s === 'idle') setOpen(false)
    })
    const offOpen = updates.onOpen(() => setOpen(true))
    return () => {
      offState()
      offOpen()
    }
  }, [])
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', key)
    }
  }, [open])

  const updates = api()
  if (!updates || !state) return null
  const s = state
  const act = updates.act
  const pill =
    s.s === 'available' ? (
      <>
        <Download size={15} strokeWidth={2.2} />
        Update available
      </>
    ) : s.s === 'downloading' ? (
      <>
        <Ring part={percent(s)} />
        Downloading {percent(s)}%
      </>
    ) : s.s === 'ready' ? (
      <>
        <RotateCw size={15} strokeWidth={2.2} />
        Restart to update
      </>
    ) : s.s === 'failed' ? (
      <>
        <TriangleAlert size={15} strokeWidth={2.2} />
        Update didn’t download
      </>
    ) : s.s === 'updated' ? (
      <>
        <Sparkles size={15} strokeWidth={2.2} />
        What’s new
      </>
    ) : null
  // With no pill and no card there is nothing to draw.
  if (!pill && !open) return null
  const see = (url: string) => window.open(url, '_blank', 'noreferrer')

  return (
    <div className="updates" ref={root}>
      {pill && (
        <button
          type="button"
          className={`update-pill ${s.s}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {pill}
        </button>
      )}
      {open && (
        <Dropdown className="update-card" role="dialog" aria-label="Make Room update">
          {s.s === 'available' && (
            <>
              <div className="update-head">
                <strong>Make Room {s.version}</strong>
                <span>
                  You have {s.current}
                  {s.bytes ? ` · ${mb(s.bytes)} MB download` : ''}
                </span>
              </div>
              {(s.notes.length > 0 || s.page) && (
                <div className="update-notes">
                  {s.notes.length > 0 && <b>What’s new</b>}
                  {s.notes.map((n) => (
                    <span key={n}>{n}</span>
                  ))}
                  {s.page && (
                    <button type="button" className="update-link" onClick={() => see(s.page!)}>
                      See all changes
                    </button>
                  )}
                </div>
              )}
              <div className="update-btns">
                <button type="button" className="btn sm go grow" onClick={() => act('download')}>
                  Download and install
                </button>
                <button type="button" className="btn sm" onClick={() => setOpen(false)}>
                  Not now
                </button>
              </div>
              <button type="button" className="update-skip" onClick={() => act('skip')}>
                Skip this version
              </button>
            </>
          )}
          {s.s === 'downloading' && (
            <>
              <div className="update-head">
                <strong>Downloading {s.version}</strong>
                <span>{s.total ? `${mb(s.done)} of ${mb(s.total)} MB` : 'Starting…'}</span>
              </div>
              <div className="update-bar">
                <i style={{ width: `${percent(s)}%` }} />
              </div>
              <p>Keep working. Nothing changes until you restart.</p>
              <div className="update-btns">
                <button type="button" className="btn sm" onClick={() => act('cancel')}>
                  Cancel download
                </button>
              </div>
            </>
          )}
          {s.s === 'ready' && (
            <>
              <div className="update-head">
                <strong>{s.version} is ready</strong>
                <span>Restart Make Room to switch to it. Your designs are saved.</span>
              </div>
              <div className="update-btns">
                <button type="button" className="btn sm go grow" onClick={() => act('restart')}>
                  Restart now
                </button>
                <button type="button" className="btn sm" onClick={() => setOpen(false)}>
                  Later
                </button>
              </div>
            </>
          )}
          {s.s === 'failed' && (
            <>
              <div className="update-head">
                <strong>{s.version} didn’t download</strong>
                <span>
                  {s.reason}. You are still on {s.current} and nothing changed.
                </span>
              </div>
              <div className="update-btns">
                <button type="button" className="btn sm go" onClick={() => act('download')}>
                  Try again
                </button>
                {s.page && (
                  <button type="button" className="btn sm grow" onClick={() => see(s.page!)}>
                    Open the download page
                  </button>
                )}
              </div>
            </>
          )}
          {s.s === 'updated' && (
            <>
              <div className="update-head">
                <strong>Make Room is updated</strong>
                <span>
                  You now have {s.current}. You had {s.from}.
                </span>
              </div>
              {(s.notes.length > 0 || s.page) && (
                <div className="update-notes">
                  {s.notes.length > 0 && <b>What’s new</b>}
                  {s.notes.map((n) => (
                    <span key={n}>{n}</span>
                  ))}
                  {s.page && (
                    <button type="button" className="update-link" onClick={() => see(s.page!)}>
                      See all changes
                    </button>
                  )}
                </div>
              )}
              <div className="update-btns">
                <button type="button" className="btn sm go" onClick={() => act('done')}>
                  OK
                </button>
              </div>
            </>
          )}
          {s.s === 'checking' && (
            <div className="update-head">
              <strong>Checking for updates…</strong>
              <span>You have Make Room {s.current}</span>
            </div>
          )}
          {s.s === 'latest' && (
            <>
              <div className="update-head">
                <strong>You have the latest version</strong>
                <span>Make Room {s.current} · Checked just now</span>
              </div>
              <div className="update-btns">
                <button type="button" className="btn sm" onClick={() => act('done')}>
                  OK
                </button>
              </div>
            </>
          )}
          {s.s === 'unreachable' && (
            <>
              <div className="update-head">
                <strong>Couldn’t check for updates</strong>
                <span>
                  {s.reason}. You have Make Room {s.current}.
                </span>
              </div>
              <div className="update-btns">
                <button type="button" className="btn sm go" onClick={() => act('check')}>
                  Try again
                </button>
                <button type="button" className="btn sm" onClick={() => act('done')}>
                  OK
                </button>
              </div>
            </>
          )}
        </Dropdown>
      )}
    </div>
  )
}
